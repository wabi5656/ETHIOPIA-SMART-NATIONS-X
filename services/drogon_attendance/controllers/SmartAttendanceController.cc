#include "SmartAttendanceController.h"
#include <drogon/drogon.h>
#include <json/json.h>

namespace uems {
namespace attendance {

void SmartAttendanceController::controlSession(
    const drogon::HttpRequestPtr& req,
    std::function<void(const drogon::HttpResponsePtr&)>&& callback,
    const std::string& sessionId) {
    const auto json = req->getJsonObject();
    if (!json || !json->isMember("action")) {
        auto resp = drogon::HttpResponse::newHttpJsonResponse(Json::Value{});
        resp->setStatusCode(drogon::k400BadRequest);
        callback(resp);
        return;
    }

    const std::string action = (*json)["action"].asString();
    std::string nextStatus;
    if (action == "start") {
        nextStatus = "active";
    } else if (action == "pause") {
        nextStatus = "paused";
    } else if (action == "stop") {
        nextStatus = "stopped";
    } else {
        Json::Value err;
        err["error"] = "Action must be start, pause, or stop.";
        auto resp = drogon::HttpResponse::newHttpJsonResponse(err);
        resp->setStatusCode(drogon::k400BadRequest);
        callback(resp);
        return;
    }

    auto dbClient = drogon::app().getDbClient();
    dbClient->execSqlAsync(
        "UPDATE smart_attendance_sessions SET status = $1 WHERE id = $2 RETURNING id, status, school_id",
        [callback](const drogon::orm::Result& result) {
            if (result.empty()) {
                Json::Value err;
                err["error"] = "Smart attendance session not found.";
                auto resp = drogon::HttpResponse::newHttpJsonResponse(err);
                resp->setStatusCode(drogon::k404NotFound);
                callback(resp);
                return;
            }
            Json::Value body;
            body["id"] = result[0]["id"].as<std::string>();
            body["status"] = result[0]["status"].as<std::string>();
            callback(drogon::HttpResponse::newHttpJsonResponse(body));
        },
        [callback](const drogon::orm::DrogonDbException& ex) {
            Json::Value err;
            err["error"] = ex.base().what();
            auto resp = drogon::HttpResponse::newHttpJsonResponse(err);
            resp->setStatusCode(drogon::k500InternalServerError);
            callback(resp);
        },
        nextStatus,
        sessionId);
}

void SmartAttendanceController::recordBleDetection(
    const drogon::HttpRequestPtr& req,
    std::function<void(const drogon::HttpResponsePtr&)>&& callback,
    const std::string& sessionId) {
    const auto json = req->getJsonObject();
    if (!json || !json->isMember("tokenPublicId") || !json->isMember("rssiDbm")) {
        Json::Value err;
        err["error"] = "tokenPublicId and rssiDbm are required.";
        auto resp = drogon::HttpResponse::newHttpJsonResponse(err);
        resp->setStatusCode(drogon::k400BadRequest);
        callback(resp);
        return;
    }

    const std::string tokenPublicId = (*json)["tokenPublicId"].asString();
    const int rssiDbm = (*json)["rssiDbm"].asInt();

    auto dbClient = drogon::app().getDbClient();
    dbClient->execSqlAsync(
        "SELECT s.status, s.school_id, COALESCE(c.rssi_threshold_present_dbm, -76) AS present_thresh, "
        "COALESCE(c.rssi_threshold_uncertain_dbm, -88) AS uncertain_thresh "
        "FROM smart_attendance_sessions s "
        "LEFT JOIN ble_school_calibrations c ON c.school_id = s.school_id "
        "WHERE s.id = $1 LIMIT 1",
        [callback, dbClient, sessionId, tokenPublicId, rssiDbm](const drogon::orm::Result& res) {
            if (res.empty()) {
                Json::Value err;
                err["error"] = "Session not found.";
                auto resp = drogon::HttpResponse::newHttpJsonResponse(err);
                resp->setStatusCode(drogon::k404NotFound);
                callback(resp);
                return;
            }
            const std::string status = res[0]["status"].as<std::string>();
            if (status != "active") {
                Json::Value err;
                err["error"] = "Privacy guard: session must be active before BLE token collection.";
                auto resp = drogon::HttpResponse::newHttpJsonResponse(err);
                resp->setStatusCode(drogon::k409Conflict);
                callback(resp);
                return;
            }

            const int presentThresh = res[0]["present_thresh"].as<int>();
            const int uncertainThresh = res[0]["uncertain_thresh"].as<int>();
            if (rssiDbm < uncertainThresh) {
                Json::Value out;
                out["ignoredOutOfZone"] = true;
                auto resp = drogon::HttpResponse::newHttpJsonResponse(out);
                resp->setStatusCode(drogon::k202Accepted);
                callback(resp);
                return;
            }

            const bool strongInZone = rssiDbm >= presentThresh;
            dbClient->execSqlAsync(
                "INSERT INTO smart_attendance_entries "
                "(id, session_id, school_id, student_id, student_code, student_name, grade_level, section, "
                "status, detection_method, ble_signal_rssi_dbm, signal_confidence, requires_teacher_confirmation, verified_identity) "
                "SELECT 'sment-' || md5(random()::text), $1, t.school_id, st.id, st.student_code, st.full_name, st.grade_level, st.section, "
                "'Present', 'ble_proximity', $2, $3, $4, $5 "
                "FROM student_ble_tokens t JOIN students st ON st.id = t.student_id "
                "WHERE t.token_public_id = $6 AND t.status = 'active' "
                "ON CONFLICT (session_id, student_id) DO NOTHING RETURNING id",
                [callback, strongInZone](const drogon::orm::Result& ins) {
                    Json::Value out;
                    out["ok"] = !ins.empty();
                    out["requiresTeacherConfirmation"] = !strongInZone;
                    callback(drogon::HttpResponse::newHttpJsonResponse(out));
                },
                [callback](const drogon::orm::DrogonDbException& ex) {
                    Json::Value err;
                    err["error"] = ex.base().what();
                    auto resp = drogon::HttpResponse::newHttpJsonResponse(err);
                    resp->setStatusCode(drogon::k500InternalServerError);
                    callback(resp);
                },
                sessionId,
                rssiDbm,
                strongInZone ? "strong_in_zone" : "uncertain_boundary",
                !strongInZone,
                strongInZone,
                tokenPublicId);
        },
        [callback](const drogon::orm::DrogonDbException& ex) {
            Json::Value err;
            err["error"] = ex.base().what();
            auto resp = drogon::HttpResponse::newHttpJsonResponse(err);
            resp->setStatusCode(drogon::k500InternalServerError);
            callback(resp);
        },
        sessionId);
}

}  // namespace attendance
}  // namespace uems
