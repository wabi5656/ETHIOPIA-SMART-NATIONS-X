#pragma once

#include <drogon/HttpController.h>
#include <drogon/orm/DbClient.h>

namespace uems {
namespace attendance {

/**
 * High-concurrency C++ Drogon Smart 20-Meter BLE Attendance Controller.
 * Targets the exact PostgreSQL schema in server/sql/migrations/010_identity_cert_and_smart_attendance.sql
 * and preserves teacher-manual-control privacy rules (sessions stay OFF / 'idle' until teacher activates).
 */
class SmartAttendanceController : public drogon::HttpController<SmartAttendanceController> {
  public:
    METHOD_LIST_BEGIN
    ADD_METHOD_TO(SmartAttendanceController::controlSession,
                  "/api/smart-attendance/sessions/{1}/control",
                  drogon::Post);
    ADD_METHOD_TO(SmartAttendanceController::recordBleDetection,
                  "/api/smart-attendance/sessions/{1}/ble-detect",
                  drogon::Post);
    METHOD_LIST_END

    void controlSession(const drogon::HttpRequestPtr& req,
                        std::function<void(const drogon::HttpResponsePtr&)>&& callback,
                        const std::string& sessionId);

    void recordBleDetection(const drogon::HttpRequestPtr& req,
                            std::function<void(const drogon::HttpResponsePtr&)>&& callback,
                            const std::string& sessionId);
};

}  // namespace attendance
}  // namespace uems
