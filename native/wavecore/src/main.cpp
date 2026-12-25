#include "wavecore/AudioEngine.hpp"

#include <filesystem>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>

namespace {

std::string jsonEscape(const std::string& value) {
    std::ostringstream out;
    for (const unsigned char ch : value) {
        switch (ch) {
            case '"': out << "\\\""; break;
            case '\\': out << "\\\\"; break;
            case '\b': out << "\\b"; break;
            case '\f': out << "\\f"; break;
            case '\n': out << "\\n"; break;
            case '\r': out << "\\r"; break;
            case '\t': out << "\\t"; break;
            default:
                if (ch < 0x20) {
                    out << "\\u" << std::hex << std::setw(4)
                        << std::setfill('0') << static_cast<int>(ch) << std::dec;
                } else {
                    out << static_cast<char>(ch);
                }
        }
    }
    return out.str();
}

void emitOk(const std::string& event, const std::string& id = {}) {
    std::cout << "{\"ok\":true,\"event\":\"" << jsonEscape(event) << "\"";
    if (!id.empty()) std::cout << ",\"id\":\"" << jsonEscape(id) << "\"";
    std::cout << "}" << std::endl;
}

void emitError(const std::string& message, const std::string& id = {}) {
    std::cout << "{\"ok\":false,\"error\":\"" << jsonEscape(message) << "\"";
    if (!id.empty()) std::cout << ",\"id\":\"" << jsonEscape(id) << "\"";
    std::cout << "}" << std::endl;
}

} // namespace

int main() {
    wavecore::AudioEngine engine;
    std::string error;

    if (!engine.initialize(error)) {
        emitError(error);
        return 1;
    }

    std::cout << "{\"ok\":true,\"event\":\"ready\",\"product\":\"WAVECORE\","
              << "\"backend\":\"" << wavecore::AudioEngine::backendName()
              << "\",\"device\":\"" << jsonEscape(engine.playbackDeviceName())
              << "\",\"sampleRate\":" << engine.playbackSampleRate()
              << ",\"channels\":" << engine.playbackChannels()
              << ",\"protocol\":1}" << std::endl;

    std::string line;
    while (std::getline(std::cin, line)) {
        if (line.empty()) continue;

        std::istringstream input(line);
        std::string command;
        input >> command;

        if (command == "QUIT") {
            emitOk("shutdown");
            break;
        }

        if (command == "LOAD" || command == "LOAD_STREAM") {
            std::string id;
            std::string path;
            input >> id >> std::quoted(path);
            if (!input || id.empty() || path.empty()) {
                emitError("Expected: LOAD <id> \"<absolute file path>\"");
                continue;
            }

            const bool stream = command == "LOAD_STREAM";
            if (engine.loadCue(id, std::filesystem::u8path(path), stream, error)) {
                emitOk(stream ? "cue_loaded_streaming" : "cue_loaded", id);
            } else {
                emitError(error, id);
            }
            continue;
        }

        if (command == "PLAY" || command == "PAUSE" || command == "STOP" || command == "UNLOAD") {
            std::string id;
            input >> id;
            if (!input || id.empty()) {
                emitError("Expected: " + command + " <id>");
                continue;
            }

            bool ok = false;
            if (command == "PLAY") ok = engine.playCue(id, error);
            else if (command == "PAUSE") ok = engine.pauseCue(id, error);
            else if (command == "STOP") ok = engine.stopCue(id, error);
            else ok = engine.unloadCue(id, error);

            if (ok) {
                emitOk(command == "PLAY" ? "cue_playing" :
                       command == "PAUSE" ? "cue_paused" :
                       command == "STOP" ? "cue_stopped" : "cue_unloaded", id);
            } else {
                emitError(error, id);
            }
            continue;
        }

        if (command == "GAIN" || command == "MASTER") {
            std::string id;
            float gain = 1.0f;
            if (command == "GAIN") input >> id >> gain;
            else input >> gain;

            if (!input || (command == "GAIN" && id.empty())) {
                emitError(command == "GAIN" ? "Expected: GAIN <id> <0.0..2.0>"
                                            : "Expected: MASTER <0.0..2.0>");
                continue;
            }

            const bool ok = command == "GAIN"
                ? engine.setCueGain(id, gain, error)
                : engine.setMasterGain(gain, error);
            if (ok) emitOk(command == "GAIN" ? "cue_gain_changed" : "master_gain_changed", id);
            else emitError(error, id);
            continue;
        }

        if (command == "FADE") {
            std::string id;
            float from = 0.0f;
            float to = 1.0f;
            unsigned int durationMs = 0;
            int startIfStopped = 1;
            input >> id >> from >> to >> durationMs >> startIfStopped;
            if (!input || id.empty()) {
                emitError("Expected: FADE <id> <from> <to> <duration-ms>");
                continue;
            }
            if (startIfStopped != 0 && startIfStopped != 1) {
                emitError("FADE startIfStopped must be 0 or 1", id);
                continue;
            }
            if (engine.fadeCue(id, from, to, durationMs, startIfStopped == 1, error)) {
                emitOk("cue_fade_started", id);
            } else {
                emitError(error, id);
            }
            continue;
        }

        if (command == "STOPALL") {
            if (engine.stopAll(error)) emitOk("all_cues_stopped");
            else emitError(error);
            continue;
        }

        if (command == "SEEK") {
            std::string id;
            float position = 0.0f;
            input >> id >> position;
            if (!input || id.empty()) {
                emitError("Expected: SEEK <id> <seconds>");
                continue;
            }
            if (engine.seekCue(id, position, error)) emitOk("cue_seeked", id);
            else emitError(error, id);
            continue;
        }

        if (command == "LOOP") {
            std::string id;
            int enabled = 0;
            input >> id >> enabled;
            if (!input || id.empty() || (enabled != 0 && enabled != 1)) {
                emitError("Expected: LOOP <id> <0|1>");
                continue;
            }
            if (engine.setCueLooping(id, enabled == 1, error)) emitOk("cue_loop_changed", id);
            else emitError(error, id);
            continue;
        }

        if (command == "STATUS") {
            std::string id;
            input >> id;
            bool playing = false;
            float gain = 1.0f;
            float position = 0.0f;
            float duration = 0.0f;
            if (!input || id.empty()) {
                emitError("Expected: STATUS <id>");
                continue;
            }
            if (!engine.cueIsPlaying(id, playing, error) ||
                !engine.cueGain(id, gain, error) ||
                !engine.cuePosition(id, position, duration, error)) {
                emitError(error, id);
                continue;
            }
            std::cout << "{\"ok\":true,\"event\":\"cue_status\",\"id\":\""
                      << jsonEscape(id) << "\",\"playing\":"
                      << (playing ? "true" : "false") << ",\"gain\":" << gain
                      << ",\"positionSeconds\":" << position
                      << ",\"durationSeconds\":" << duration << "}"
                      << std::endl;
            continue;
        }

        emitError("Unknown command: " + command);
    }

    engine.shutdown();
    return 0;
}
