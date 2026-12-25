#include "wavecore/AudioEngine.hpp"

#include <algorithm>
#include <cmath>

namespace wavecore {

AudioEngine::~AudioEngine() {
    shutdown();
}

bool AudioEngine::initialize(std::string& error) {
    if (engineInitialized_) {
        error.clear();
        return true;
    }

#if defined(_WIN32)
    const ma_backend backend = ma_backend_wasapi;
    const ma_result contextResult = ma_context_init(&backend, 1, nullptr, &context_);
#else
    const ma_result contextResult = ma_context_init(nullptr, 0, nullptr, &context_);
#endif
    if (contextResult != MA_SUCCESS) {
        error = std::string("Audio context initialization failed: ") +
                ma_result_description(contextResult);
        return false;
    }
    contextInitialized_ = true;

    // Select the actual Windows default render endpoint explicitly. If Windows
    // has no endpoint flagged as default, use the first enumerated playback device.
    ma_device_info* playbackInfos = nullptr;
    ma_uint32 playbackCount = 0;
    ma_device_id selectedPlaybackDeviceId{};
    const ma_device_id* selectedPlaybackDeviceIdPtr = nullptr;
    const ma_result enumerationResult =
        ma_context_get_devices(&context_, &playbackInfos, &playbackCount, nullptr, nullptr);

    if (enumerationResult == MA_SUCCESS && playbackCount > 0) {
        ma_uint32 selectedIndex = 0;
        for (ma_uint32 i = 0; i < playbackCount; ++i) {
            if (playbackInfos[i].isDefault == MA_TRUE) {
                selectedIndex = i;
                break;
            }
        }
        selectedPlaybackDeviceId = playbackInfos[selectedIndex].id;
        selectedPlaybackDeviceIdPtr = &selectedPlaybackDeviceId;
    }

    ma_engine_config config = ma_engine_config_init();
    config.pContext = &context_;
    config.pPlaybackDeviceID = const_cast<ma_device_id*>(selectedPlaybackDeviceIdPtr);
    // Let WASAPI use the endpoint's native sample rate. Miniaudio will handle
    // source-rate conversion, avoiding a forced device format.
    config.sampleRate = 0;
    config.channels = 0;

    const ma_result engineResult = ma_engine_init(&config, &engine_);
    if (engineResult != MA_SUCCESS) {
        error = std::string("WAVECORE playback device initialization failed: ") +
                ma_result_description(engineResult);
        ma_context_uninit(&context_);
        contextInitialized_ = false;
        return false;
    }

    engineInitialized_ = true;

    ma_device* playbackDevice = ma_engine_get_device(&engine_);
    if (playbackDevice == nullptr) {
        error = "WAVECORE initialized without a Windows playback device.";
        ma_engine_uninit(&engine_);
        engineInitialized_ = false;
        ma_context_uninit(&context_);
        contextInitialized_ = false;
        return false;
    }

    // ma_engine normally auto-starts. Explicitly start it if the device reports
    // another state, then refuse to report READY unless playback is really active.
    if (ma_device_get_state(playbackDevice) != ma_device_state_started) {
        const ma_result startResult = ma_engine_start(&engine_);
        if (startResult != MA_SUCCESS) {
            error = std::string("WAVECORE could not start the playback device: ") +
                    ma_result_description(startResult);
            ma_engine_uninit(&engine_);
            engineInitialized_ = false;
            ma_context_uninit(&context_);
            contextInitialized_ = false;
            return false;
        }
    }

    if (ma_device_get_state(playbackDevice) != ma_device_state_started) {
        error = "WAVECORE playback device did not enter the started state.";
        ma_engine_uninit(&engine_);
        engineInitialized_ = false;
        ma_context_uninit(&context_);
        contextInitialized_ = false;
        return false;
    }

    char deviceName[256]{};
    if (ma_device_get_name(playbackDevice, ma_device_type_playback,
                           deviceName, sizeof(deviceName), nullptr) == MA_SUCCESS) {
        playbackDeviceName_ = deviceName;
    } else {
        playbackDeviceName_ = "Windows default playback device";
    }
    playbackSampleRate_ = playbackDevice->sampleRate;
    playbackChannels_ = playbackDevice->playback.channels;

    error.clear();
    return true;
}

void AudioEngine::shutdown() noexcept {
    for (auto& entry : cues_) {
        if (entry.second && entry.second->initialized) {
            ma_sound_stop(&entry.second->sound);
            ma_sound_uninit(&entry.second->sound);
            entry.second->initialized = false;
        }
    }
    cues_.clear();

    if (engineInitialized_) {
        ma_engine_uninit(&engine_);
        engineInitialized_ = false;
    }

    if (contextInitialized_) {
        ma_context_uninit(&context_);
        contextInitialized_ = false;
    }

    playbackDeviceName_.clear();
    playbackSampleRate_ = 0;
    playbackChannels_ = 0;
}

bool AudioEngine::isInitialized() const noexcept {
    return engineInitialized_;
}

const std::string& AudioEngine::playbackDeviceName() const noexcept {
    return playbackDeviceName_;
}

unsigned int AudioEngine::playbackSampleRate() const noexcept {
    return playbackSampleRate_;
}

unsigned int AudioEngine::playbackChannels() const noexcept {
    return playbackChannels_;
}

bool AudioEngine::loadCue(const std::string& id,
                          const std::filesystem::path& file,
                          bool streamFromDisk,
                          std::string& error) {
    if (!engineInitialized_) {
        error = "Audio engine is not initialized.";
        return false;
    }
    if (id.empty() || file.empty()) {
        error = "Cue ID and audio file path are required.";
        return false;
    }

    unloadCue(id, error);
    error.clear();

    auto cue = std::make_unique<Cue>();
    const ma_uint32 flags = streamFromDisk ? MA_SOUND_FLAG_STREAM : 0;

#if defined(_WIN32)
    const std::wstring nativePath = file.wstring();
    const ma_result result = ma_sound_init_from_file_w(
        &engine_, nativePath.c_str(), flags, nullptr, nullptr, &cue->sound);
#else
    const std::string nativePath = file.string();
    const ma_result result = ma_sound_init_from_file(
        &engine_, nativePath.c_str(), flags, nullptr, nullptr, &cue->sound);
#endif

    if (result != MA_SUCCESS) {
        error = std::string("Could not load audio file: ") + ma_result_description(result);
        return false;
    }

    cue->initialized = true;
    ma_sound_set_spatialization_enabled(&cue->sound, MA_FALSE);
    ma_sound_set_looping(&cue->sound, MA_FALSE);
    ma_sound_set_volume(&cue->sound, 1.0f);
    cues_.emplace(id, std::move(cue));
    error.clear();
    return true;
}

bool AudioEngine::unloadCue(const std::string& id, std::string& error) {
    const auto it = cues_.find(id);
    if (it == cues_.end()) {
        error.clear();
        return true;
    }

    if (it->second && it->second->initialized) {
        ma_sound_stop(&it->second->sound);
        ma_sound_uninit(&it->second->sound);
        it->second->initialized = false;
    }
    cues_.erase(it);
    error.clear();
    return true;
}

AudioEngine::Cue* AudioEngine::findCue(const std::string& id, std::string& error) const {
    const auto it = cues_.find(id);
    if (it == cues_.end() || !it->second || !it->second->initialized) {
        error = "Cue not found: " + id;
        return nullptr;
    }
    return it->second.get();
}

bool AudioEngine::playCue(const std::string& id, std::string& error) {
    Cue* cue = findCue(id, error);
    if (!cue) return false;

    if (ma_sound_at_end(&cue->sound)) {
        const ma_result seekResult = ma_sound_seek_to_pcm_frame(&cue->sound, 0);
        if (seekResult != MA_SUCCESS) {
            error = std::string("Could not rewind cue: ") + ma_result_description(seekResult);
            return false;
        }
    }

    const ma_result result = ma_sound_start(&cue->sound);
    if (result != MA_SUCCESS) {
        error = std::string("Could not start cue: ") + ma_result_description(result);
        return false;
    }
    error.clear();
    return true;
}

bool AudioEngine::pauseCue(const std::string& id, std::string& error) {
    Cue* cue = findCue(id, error);
    if (!cue) return false;

    const ma_result result = ma_sound_stop(&cue->sound);
    if (result != MA_SUCCESS) {
        error = std::string("Could not pause cue: ") + ma_result_description(result);
        return false;
    }
    error.clear();
    return true;
}

bool AudioEngine::stopCue(const std::string& id, std::string& error) {
    Cue* cue = findCue(id, error);
    if (!cue) return false;

    const ma_result stopResult = ma_sound_stop(&cue->sound);
    const ma_result seekResult = ma_sound_seek_to_pcm_frame(&cue->sound, 0);
    if (stopResult != MA_SUCCESS || seekResult != MA_SUCCESS) {
        const ma_result result = stopResult != MA_SUCCESS ? stopResult : seekResult;
        error = std::string("Could not reset cue: ") + ma_result_description(result);
        return false;
    }
    error.clear();
    return true;
}

bool AudioEngine::stopAll(std::string& error) {
    bool success = true;
    std::string firstError;

    for (auto& entry : cues_) {
        if (!entry.second || !entry.second->initialized) continue;
        const ma_result stopResult = ma_sound_stop(&entry.second->sound);
        const ma_result seekResult = ma_sound_seek_to_pcm_frame(&entry.second->sound, 0);
        if ((stopResult != MA_SUCCESS || seekResult != MA_SUCCESS) && success) {
            const ma_result result = stopResult != MA_SUCCESS ? stopResult : seekResult;
            firstError = std::string("Could not stop cue ") + entry.first + ": " +
                         ma_result_description(result);
            success = false;
        }
    }

    if (!success) {
        error = firstError;
        return false;
    }
    error.clear();
    return true;
}

bool AudioEngine::seekCue(const std::string& id, float positionSeconds, std::string& error) {
    Cue* cue = findCue(id, error);
    if (!cue) return false;
    if (!std::isfinite(positionSeconds) || positionSeconds < 0.0f) {
        error = "Seek position must be a non-negative finite number.";
        return false;
    }

    const ma_result result = ma_sound_seek_to_second(&cue->sound, positionSeconds);
    if (result != MA_SUCCESS) {
        error = std::string("Could not seek cue: ") + ma_result_description(result);
        return false;
    }
    error.clear();
    return true;
}

bool AudioEngine::setCueGain(const std::string& id, float gain, std::string& error) {
    Cue* cue = findCue(id, error);
    if (!cue) return false;
    if (!std::isfinite(gain)) {
        error = "Gain must be a finite number.";
        return false;
    }
    ma_sound_set_volume(&cue->sound, std::clamp(gain, 0.0f, 2.0f));
    error.clear();
    return true;
}

bool AudioEngine::fadeCue(const std::string& id, float from, float to,
                          unsigned int durationMs, bool startIfStopped,
                          std::string& error) {
    Cue* cue = findCue(id, error);
    if (!cue) return false;
    if (!std::isfinite(from) || !std::isfinite(to)) {
        error = "Fade levels must be finite numbers.";
        return false;
    }

    const float startGain = std::clamp(from, 0.0f, 2.0f);
    const float endGain = std::clamp(to, 0.0f, 2.0f);
    ma_sound_set_volume(&cue->sound, startGain);
    ma_sound_set_fade_in_milliseconds(&cue->sound, startGain, endGain, durationMs);

    if (startIfStopped && !ma_sound_is_playing(&cue->sound)) {
        if (ma_sound_at_end(&cue->sound)) {
            const ma_result seekResult = ma_sound_seek_to_pcm_frame(&cue->sound, 0);
            if (seekResult != MA_SUCCESS) {
                error = std::string("Could not rewind fading cue: ") +
                        ma_result_description(seekResult);
                return false;
            }
        }
        const ma_result result = ma_sound_start(&cue->sound);
        if (result != MA_SUCCESS) {
            error = std::string("Could not start fading cue: ") + ma_result_description(result);
            return false;
        }
    }
    error.clear();
    return true;
}

bool AudioEngine::setCueLooping(const std::string& id, bool looping, std::string& error) {
    Cue* cue = findCue(id, error);
    if (!cue) return false;
    ma_sound_set_looping(&cue->sound, looping ? MA_TRUE : MA_FALSE);
    error.clear();
    return true;
}

bool AudioEngine::setMasterGain(float gain, std::string& error) {
    if (!engineInitialized_) {
        error = "Audio engine is not initialized.";
        return false;
    }
    if (!std::isfinite(gain)) {
        error = "Master gain must be a finite number.";
        return false;
    }
    const ma_result result = ma_engine_set_volume(&engine_, std::clamp(gain, 0.0f, 2.0f));
    if (result != MA_SUCCESS) {
        error = std::string("Could not set master gain: ") + ma_result_description(result);
        return false;
    }
    error.clear();
    return true;
}

bool AudioEngine::cueIsPlaying(const std::string& id, bool& playing, std::string& error) const {
    Cue* cue = findCue(id, error);
    if (!cue) return false;
    playing = ma_sound_is_playing(&cue->sound) == MA_TRUE;
    error.clear();
    return true;
}

bool AudioEngine::cueGain(const std::string& id, float& gain, std::string& error) const {
    Cue* cue = findCue(id, error);
    if (!cue) return false;
    gain = ma_sound_get_volume(&cue->sound);
    error.clear();
    return true;
}

bool AudioEngine::cuePosition(const std::string& id, float& positionSeconds,
                              float& durationSeconds, std::string& error) const {
    Cue* cue = findCue(id, error);
    if (!cue) return false;

    const ma_result cursorResult =
        ma_sound_get_cursor_in_seconds(&cue->sound, &positionSeconds);
    if (cursorResult != MA_SUCCESS) {
        error = std::string("Could not read cue position: ") +
                ma_result_description(cursorResult);
        return false;
    }

    const ma_result lengthResult =
        ma_sound_get_length_in_seconds(&cue->sound, &durationSeconds);
    if (lengthResult != MA_SUCCESS) {
        error = std::string("Could not read cue duration: ") +
                ma_result_description(lengthResult);
        return false;
    }

    error.clear();
    return true;
}

const char* AudioEngine::backendName() noexcept {
#if defined(_WIN32)
    return "WASAPI";
#else
    return "MINIAUDIO_DEFAULT";
#endif
}

} // namespace wavecore
