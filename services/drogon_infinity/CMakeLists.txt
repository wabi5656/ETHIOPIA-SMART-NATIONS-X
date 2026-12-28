cmake_minimum_required(VERSION 3.16)
project(uems_infinity_engine CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Drogon CONFIG REQUIRED)

add_executable(uems_infinity_engine
    controllers/UniversalIdentityController.cc
    controllers/GlobalGovernanceController.cc
)

target_include_directories(uems_infinity_engine PRIVATE ${CMAKE_CURRENT_SOURCE_DIR})
target_link_libraries(uems_infinity_engine PRIVATE Drogon::Drogon)
