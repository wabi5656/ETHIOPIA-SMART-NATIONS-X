cmake_minimum_required(VERSION 3.16)
project(uems_drogon_attendance CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Drogon CONFIG REQUIRED)

add_executable(uems_drogon_attendance
    controllers/SmartAttendanceController.cc
)

target_include_directories(uems_drogon_attendance PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})
target_link_libraries(uems_drogon_attendance PRIVATE Drogon::Drogon)
