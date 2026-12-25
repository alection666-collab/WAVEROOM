cmake_minimum_required(VERSION 3.22)

project(WAVECORE VERSION 0.1.0 LANGUAGES C CXX)

include(FetchContent)

set(MINIAUDIO_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(MINIAUDIO_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(MINIAUDIO_BUILD_TOOLS OFF CACHE BOOL "" FORCE)
set(MINIAUDIO_INSTALL OFF CACHE BOOL "" FORCE)
set(MINIAUDIO_ENABLE_ONLY_SPECIFIC_BACKENDS ON CACHE BOOL "" FORCE)
set(MINIAUDIO_ENABLE_WASAPI ON CACHE BOOL "" FORCE)

FetchContent_Declare(
    miniaudio
    GIT_REPOSITORY https://github.com/mackron/miniaudio.git
    GIT_TAG 877ea4a7c2601c7b0f2a44e83dfac42e6470fea6
    GIT_SHALLOW FALSE
)
FetchContent_MakeAvailable(miniaudio)

add_library(wavecore STATIC src/AudioEngine.cpp)
target_compile_features(wavecore PUBLIC cxx_std_17)
target_include_directories(wavecore PUBLIC
    $<BUILD_INTERFACE:${CMAKE_CURRENT_SOURCE_DIR}/include>
)
target_link_libraries(wavecore PUBLIC miniaudio)

if(WIN32)
    target_compile_definitions(wavecore PUBLIC WIN32_LEAN_AND_MEAN NOMINMAX)
endif()

add_executable(wavecore-host src/main.cpp)
target_compile_features(wavecore-host PRIVATE cxx_std_17)
target_link_libraries(wavecore-host PRIVATE wavecore)

if(MSVC)
    target_compile_options(wavecore PRIVATE /W4 /permissive-)
    target_compile_options(wavecore-host PRIVATE /W4 /permissive-)
else()
    target_compile_options(wavecore PRIVATE -Wall -Wextra -Wpedantic)
    target_compile_options(wavecore-host PRIVATE -Wall -Wextra -Wpedantic)
endif()

install(TARGETS wavecore wavecore-host
    ARCHIVE DESTINATION lib
    RUNTIME DESTINATION bin
)
