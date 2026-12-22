cmake_minimum_required(VERSION 3.22.1)
project(
    ap_aura_native
    LANGUAGES C CXX
)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

add_library(
    ap_aura_native
    SHARED
    ap_native_bridge.cpp
)

find_library(
    android_log
    log
)

target_compile_options(
    ap_aura_native
    PRIVATE
    -Wall
    -Wextra
    -fstack-protector-strong
)

target_link_options(
    ap_aura_native
    PRIVATE
    -Wl,-z,max-page-size=16384
)

target_link_libraries(
    ap_aura_native
    PRIVATE
    ${android_log}
)
