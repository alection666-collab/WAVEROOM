#pragma once

#include <miniaudio.h>

#include <filesystem>
#include <memory>
#include <string>
#include <unordered_map>

namespace wavecore {

class AudioEngine final {
public:
    AudioEngine() = default;
    ~AudioEngine();

    AudioEngine(const AudioEngine&) = delete;
    AudioEngine& operator=(const AudioEngine&) = delete;

    bool initialize(std::string& error);
    void shutdown() noexcept;
    bool isInitialized() const noexcept;

    bool loadCue(const std::string& id,
                 const std::filesystem::path& file,
                 bool streamFromDisk,
                 std::string& error);
    bool unloadCue(const std::string& id, std::string& error);
    bool playCue(const std::string& id, std::string& error);
    bool pauseCue(const std::string& id, std::string& error);
    bool stopCue(const std::string& id, std::string& error);
    bool stopAll(std::string& error);
    bool seekCue(const std::string& id, float positionSeconds, std::string& error);
    bool setCueGain(const std::string& id, float gain, std::string& error);
    bool fadeCue(const std::string& id, float from, float to,
                 unsigned int durationMs, bool startIfStopped,
                 std::string& error);
    bool setCueLooping(const std::string& id, bool looping, std::string& error);
    bool setMasterGain(float gain, std::string& error);

    bool cueIsPlaying(const std::string& id, bool& playing, std::string& error) const;
    bool cueGain(const std::string& id, float& gain, std::string& error) const;
    bool cuePosition(const std::string& id, float& positionSeconds,
                     float& durationSeconds, std::string& error) const;

    static const char* backendName() noexcept;
    const std::string& playbackDeviceName() const noexcept;
    unsigned int playbackSampleRate() const noexcept;
    unsigned int playbackChannels() const noexcept;

private:
    struct Cue {
        ma_sound sound{};
        bool initialized = false;
    };

    Cue* findCue(const std::string& id, std::string& error) const;

    ma_context context_{};
    ma_engine engine_{};
    bool contextInitialized_ = false;
    bool engineInitialized_ = false;
    std::string playbackDeviceName_;
    unsigned int playbackSampleRate_ = 0;
    unsigned int playbackChannels_ = 0;
    std::unordered_map<std::string, std::unique_ptr<Cue>> cues_;
};

} // namespace wavecore
