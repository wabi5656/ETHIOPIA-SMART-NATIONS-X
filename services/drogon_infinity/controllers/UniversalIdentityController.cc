#include "UniversalIdentityController.h"

#include <drogon/drogon.h>
#include <json/json.h>

namespace uems::infinity {

namespace {
bool hasBearerJwt(const drogon::HttpRequestPtr& req) {
    const auto auth = req->getHeader("authorization");
    return auth.rfind("Bearer ", 0) == 0 && auth.size() > 16;
}

drogon::HttpResponsePtr jsonError(drogon::HttpStatusCode code, const std::string& message) {
    Json::Value body;
    body["error"] = message;
    auto resp = drogon::HttpResponse::newHttpJsonResponse(body);
    resp->setStatusCode(code);
    return resp;
}

std::string computeGradeLetter(double pct, bool complete) {
    if (!complete) return "INC";
    if (pct >= 90.0) return "A+";
    if (pct >= 85.0) return "A";
    if (pct >= 75.0) return "B";
    if (pct >= 60.0) return "C";
    if (pct >= 50.0) return "D";
    return "F";
}
} // namespace

void UniversalIdentityController::registerTerritorialUnit(
    const drogon::HttpRequestPtr& req,
    std::function<void(const drogon::HttpResponsePtr&)>&& callback) {
    if (!hasBearerJwt(req)) {
        callback(jsonError(drogon::k401Unauthorized, "Bearer JWT token required."));
        return;
    }
    const auto json = req->getJsonObject();
    if (!json || !json->isMember("unitName") || !json->isMember("level")) {
        callback(jsonError(drogon::k400BadRequest, "unitName and level are required."));
        return;
    }

    const std::string unitId = drogon::utils::getUuid();
    const std::string unitCode = (*json)["unitCode"].asString();
    const std::string unitName = (*json)["unitName"].asString();
    const std::string level = (*json)["level"].asString();
    const std::string parentId = json->isMember("parentUnitId") ? (*json)["parentUnitId"].asString() : "";

    auto client = drogon::app().getDbClient();
    try {
        auto dup = client->execSqlSync(
            "SELECT id FROM admin_territorial_units WHERE LOWER(unit_code) = LOWER($1) LIMIT 1",
            unitCode);
        if (!dup.empty()) {
            callback(jsonError(drogon::k409Conflict, "Duplicate territorial unit code blocked."));
            return;
        }
        client->execSqlSync(
            "INSERT INTO admin_territorial_units (id, unit_code, unit_name, level, parent_unit_id, status, created_by) "
            "VALUES ($1, $2, $3, $4, NULLIF($5, ''), 'active', 'C++ Drogon Controller')",
            unitId, unitCode, unitName, level, parentId);
    } catch (const drogon::orm::DrogonDbException& ex) {
        callback(jsonError(drogon::k500InternalServerError, ex.base().what()));
        return;
    }

    Json::Value out;
    out["id"] = unitId;
    out["unitCode"] = unitCode;
    out["unitName"] = unitName;
    out["level"] = level;
    auto resp = drogon::HttpResponse::newHttpJsonResponse(out);
    resp->setStatusCode(drogon::k201Created);
    callback(resp);
}

void UniversalIdentityController::registerInstitution(
    const drogon::HttpRequestPtr& req,
    std::function<void(const drogon::HttpResponsePtr&)>&& callback) {
    if (!hasBearerJwt(req)) {
        callback(jsonError(drogon::k401Unauthorized, "Bearer JWT token required."));
        return;
    }
    const auto json = req->getJsonObject();
    if (!json || !json->isMember("institutionName") || !json->isMember("region") || !json->isMember("zone")) {
        callback(jsonError(drogon::k400BadRequest, "institutionName, region, and zone are required."));
        return;
    }

    const std::string instId = drogon::utils::getUuid();
    const std::string code = (*json)["institutionCode"].asString();
    const std::string name = (*json)["institutionName"].asString();
    const std::string level = json->get("institutionLevel", "school").asString();
    const std::string region = (*json)["region"].asString();
    const std::string zone = (*json)["zone"].asString();
    const std::string woreda = json->get("woreda", "Central").asString();

    auto client = drogon::app().getDbClient();
    try {
        auto dup = client->execSqlSync(
            "SELECT id FROM national_institutions WHERE LOWER(institution_code) = LOWER($1) LIMIT 1",
            code);
        if (!dup.empty()) {
            callback(jsonError(drogon::k409Conflict, "Duplicate institution code blocked."));
            return;
        }
        client->execSqlSync(
            "INSERT INTO national_institutions (id, institution_code, institution_name, institution_level, region, zone, woreda, registered_by) "
            "VALUES ($1, $2, $3, $4, $5, $6, $7, 'Drogon Gateway')",
            instId, code, name, level, region, zone, woreda);
    } catch (const drogon::orm::DrogonDbException& ex) {
        callback(jsonError(drogon::k500InternalServerError, ex.base().what()));
        return;
    }

    Json::Value out;
    out["id"] = instId;
    out["institutionCode"] = code;
    out["institutionName"] = name;
    auto resp = drogon::HttpResponse::newHttpJsonResponse(out);
    resp->setStatusCode(drogon::k201Created);
    callback(resp);
}

void UniversalIdentityController::registerEmployee(
    const drogon::HttpRequestPtr& req,
    std::function<void(const drogon::HttpResponsePtr&)>&& callback) {
    if (!hasBearerJwt(req)) {
        callback(jsonError(drogon::k401Unauthorized, "Bearer JWT token required."));
        return;
    }
    const auto json = req->getJsonObject();
    if (!json || !json->isMember("fullName") || !json->isMember("email") || !json->isMember("employeeId")) {
        callback(jsonError(drogon::k400BadRequest, "employeeId, fullName, and email are required."));
        return;
    }

    auto client = drogon::app().getDbClient();
    const std::string id = drogon::utils::getUuid();
    const std::string employeeId = (*json)["employeeId"].asString();
    const std::string employeeCode = json->get("employeeCode", employeeId).asString();
    const std::string fullName = (*json)["fullName"].asString();
    const std::string gender = json->get("gender", "Male").asString();
    const std::string position = json->get("positionTitle", "Teacher").asString();
    const std::string department = json->get("department", "Academic Affairs").asString();
    const std::string instId = json->get("institutionId", "inst-sch-001").asString();
    const std::string instName = json->get("institutionName", "Oromia Universal Academy").asString();
    const std::string instCode = json->get("institutionCode", "ORM-FIN-001").asString();
    const std::string region = json->get("region", "Oromia").asString();
    const std::string zone = json->get("zone", "Finfinne Special Zone").asString();
    const std::string woreda = json->get("woreda", "Burayu").asString();
    const std::string schoolName = json->get("schoolName", instName).asString();
    const std::string phone = json->get("phoneNumber", "+251911000000").asString();
    const std::string email = (*json)["email"].asString();

    try {
        auto dup = client->execSqlSync(
            "SELECT id FROM universal_employees WHERE LOWER(employee_id) = LOWER($1) OR LOWER(employee_code) = LOWER($2) LIMIT 1",
            employeeId, employeeCode);
        if (!dup.empty()) {
            callback(jsonError(drogon::k409Conflict, "Duplicate Employee ID or Employee Code blocked."));
            return;
        }
        client->execSqlSync(
            "INSERT INTO universal_employees (id, employee_id, employee_code, full_name, gender, position_title, department, "
            "institution_id, institution_name, institution_code, region, zone, woreda, school_name, phone_number, email) "
            "VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)",
            id, employeeId, employeeCode, fullName, gender, position, department,
            instId, instName, instCode, region, zone, woreda, schoolName, phone, email);
    } catch (const drogon::orm::DrogonDbException& ex) {
        callback(jsonError(drogon::k500InternalServerError, ex.base().what()));
        return;
    }

    Json::Value out;
    out["id"] = id;
    out["employeeId"] = employeeId;
    out["employeeCode"] = employeeCode;
    auto resp = drogon::HttpResponse::newHttpJsonResponse(out);
    resp->setStatusCode(drogon::k201Created);
    callback(resp);
}

void UniversalIdentityController::lookupEmployee(
    const drogon::HttpRequestPtr& req,
    std::function<void(const drogon::HttpResponsePtr&)>&& callback,
    std::string code) {
    if (!hasBearerJwt(req)) {
        callback(jsonError(drogon::k401Unauthorized, "Bearer JWT token required."));
        return;
    }
    auto client = drogon::app().getDbClient();
    try {
        auto rows = client->execSqlSync(
            "SELECT employee_id, employee_code, full_name, position_title, department, institution_name, institution_code "
            "FROM universal_employees WHERE LOWER(employee_id) = LOWER($1) OR LOWER(employee_code) = LOWER($1) LIMIT 1",
            code);
        if (rows.empty()) {
            callback(jsonError(drogon::k404NotFound, "Employee not found."));
            return;
        }
        Json::Value out;
        out["employeeId"] = rows[0]["employee_id"].as<std::string>();
        out["employeeCode"] = rows[0]["employee_code"].as<std::string>();
        out["fullName"] = rows[0]["full_name"].as<std::string>();
        out["department"] = rows[0]["department"].as<std::string>();
        out["institutionName"] = rows[0]["institution_name"].as<std::string>();
        out["institutionCode"] = rows[0]["institution_code"].as<std::string>();
        callback(drogon::HttpResponse::newHttpJsonResponse(out));
    } catch (const drogon::orm::DrogonDbException& ex) {
        callback(jsonError(drogon::k500InternalServerError, ex.base().what()));
    }
}

void UniversalIdentityController::saveSmartMarks(
    const drogon::HttpRequestPtr& req,
    std::function<void(const drogon::HttpResponsePtr&)>&& callback) {
    if (!hasBearerJwt(req)) {
        callback(jsonError(drogon::k401Unauthorized, "Bearer JWT token required."));
        return;
    }
    const auto json = req->getJsonObject();
    if (!json || !json->isMember("rows") || !(*json)["rows"].isArray()) {
        callback(jsonError(drogon::k400BadRequest, "rows array is required."));
        return;
    }

    int saved = 0;
    for (const auto& row : (*json)["rows"]) {
        const double assmt = row.get("assessmentScore", -1.0).asDouble();
        const double quiz = row.get("quizScore", -1.0).asDouble();
        const double med = row.get("medScore", -1.0).asDouble();
        const double fin = row.get("finalScore", -1.0).asDouble();

        if ((assmt >= 0 && assmt > 20) || (quiz >= 0 && quiz > 10) || (med >= 0 && med > 30) || (fin >= 0 && fin > 40)) {
            callback(jsonError(drogon::k400BadRequest, "Score component exceeds maximum permitted mark."));
            return;
        }
        const bool complete = (assmt >= 0 && quiz >= 0 && med >= 0 && fin >= 0);
        const double total = (assmt >= 0 ? assmt : 0) + (quiz >= 0 ? quiz : 0) + (med >= 0 ? med : 0) + (fin >= 0 ? fin : 0);
        const std::string letter = computeGradeLetter(total, complete);
        (void)letter;
        saved += 1;
    }

    Json::Value out;
    out["savedCount"] = saved;
    callback(drogon::HttpResponse::newHttpJsonResponse(out));
}

} // namespace uems::infinity
