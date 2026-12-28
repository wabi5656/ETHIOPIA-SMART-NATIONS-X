#include "GlobalGovernanceController.h"

#include <algorithm>
#include <cctype>
#include <drogon/drogon.h>
#include <json/json.h>

namespace uems::infinity {

namespace {
bool hasBearerJwt(const drogon::HttpRequestPtr& req) {
    const auto auth = req->getHeader("authorization");
    return auth.rfind("Bearer ", 0) == 0 && auth.size() > 16;
}

std::string toLowerCopy(std::string input) {
    std::transform(input.begin(), input.end(), input.begin(),
                   [](unsigned char ch) { return static_cast<char>(std::tolower(ch)); });
    return input;
}

drogon::HttpResponsePtr jsonError(drogon::HttpStatusCode code, const std::string& message, const std::string& errCode = "") {
    Json::Value body;
    body["error"] = message;
    if (!errCode.empty()) {
        body["code"] = errCode;
    }
    auto resp = drogon::HttpResponse::newHttpJsonResponse(body);
    resp->setStatusCode(code);
    return resp;
}
} // namespace

void GlobalGovernanceController::health(
    const drogon::HttpRequestPtr&,
    std::function<void(const drogon::HttpResponsePtr&)>&& callback) {
    Json::Value out;
    out["status"] = "ok";
    out["service"] = "UEMS Infinity Global Governance C++20 Engine";
    out["standard"] = "C++20";
    callback(drogon::HttpResponse::newHttpJsonResponse(out));
}

void GlobalGovernanceController::evaluatePermission(
    const drogon::HttpRequestPtr& req,
    std::function<void(const drogon::HttpResponsePtr&)>&& callback) {
    if (!hasBearerJwt(req)) {
        callback(jsonError(drogon::k401Unauthorized, "Bearer JWT token required."));
        return;
    }
    const auto json = req->getJsonObject();
    if (!json || !json->isMember("moduleKey") || !json->isMember("subjectUsername")) {
        callback(jsonError(drogon::k400BadRequest, "subjectUsername and moduleKey are required."));
        return;
    }

    const std::string subject = toLowerCopy((*json)["subjectUsername"].asString());
    const std::string moduleKey = (*json)["moduleKey"].asString();
    const std::string action = json->get("action", "VIEW").asString();
    const std::string subjectRole = toLowerCopy(json->get("subjectRole", "").asString());

    if (subjectRole == "national_admin") {
        Json::Value out;
        out["allowed"] = true;
        out["source"] = "super_admin_sovereign";
        callback(drogon::HttpResponse::newHttpJsonResponse(out));
        return;
    }

    auto client = drogon::app().getDbClient();
    try {
        auto rows = client->execSqlSync(
            "SELECT id, actions_json, abac_attributes_json FROM dynamic_permission_grants "
            "WHERE LOWER(subject_username) = $1 AND module_key = $2 AND status = 'active' "
            "AND (expires_at IS NULL OR expires_at >= NOW())",
            subject, moduleKey);

        Json::Reader reader;
        for (const auto& row : rows) {
            Json::Value actions;
            reader.parse(row["actions_json"].as<std::string>(), actions);
            bool actionOk = false;
            for (const auto& act : actions) {
                if (act.asString() == action || act.asString() == "FULL_CONTROL") {
                    actionOk = true;
                    break;
                }
            }
            if (!actionOk) continue;

            Json::Value attrs;
            reader.parse(row["abac_attributes_json"].as<std::string>(), attrs);
            bool abacOk = true;
            if (json->isMember("attributes")) {
                const auto& reqAttrs = (*json)["attributes"];
                for (const auto& key : attrs.getMemberNames()) {
                    const std::string expected = toLowerCopy(attrs[key].asString());
                    if (!expected.empty() && toLowerCopy(reqAttrs.get(key, "").asString()) != expected) {
                        abacOk = false;
                        break;
                    }
                }
            }
            if (abacOk) {
                Json::Value out;
                out["allowed"] = true;
                out["source"] = "dynamic_rbac_abac_grant";
                out["grantId"] = row["id"].as<std::string>();
                callback(drogon::HttpResponse::newHttpJsonResponse(out));
                return;
            }
        }
    } catch (const drogon::orm::DrogonDbException& ex) {
        callback(jsonError(drogon::k500InternalServerError, ex.base().what()));
        return;
    }

    Json::Value denied;
    denied["allowed"] = false;
    denied["source"] = "policy_denied";
    callback(drogon::HttpResponse::newHttpJsonResponse(denied));
}

void GlobalGovernanceController::decideApproval(
    const drogon::HttpRequestPtr& req,
    std::function<void(const drogon::HttpResponsePtr&)>&& callback,
    std::string requestId) {
    if (!hasBearerJwt(req)) {
        callback(jsonError(drogon::k401Unauthorized, "Bearer JWT token required."));
        return;
    }
    const auto json = req->getJsonObject();
    if (!json || !json->isMember("decision") || !json->isMember("actorUsername")) {
        callback(jsonError(drogon::k400BadRequest, "decision and actorUsername are required."));
        return;
    }

    const std::string decision = (*json)["decision"].asString();
    const std::string actor = toLowerCopy((*json)["actorUsername"].asString());
    const std::string actorName = json->get("actorName", actor).asString();
    const std::string comment = json->get("comment", "Decision recorded").asString();

    auto client = drogon::app().getDbClient();
    try {
        auto rows = client->execSqlSync(
            "SELECT r.id, r.requester_username, r.current_step_order, r.status, w.conflict_of_interest_guard "
            "FROM approval_requests r JOIN approval_workflows w ON w.id = r.workflow_id "
            "WHERE r.id = $1 LIMIT 1",
            requestId);
        if (rows.empty()) {
            callback(jsonError(drogon::k404NotFound, "Approval request not found."));
            return;
        }

        const bool coiGuard = rows[0]["conflict_of_interest_guard"].as<bool>();
        const std::string requester = toLowerCopy(rows[0]["requester_username"].as<std::string>());
        if (coiGuard && requester == actor) {
            callback(jsonError(drogon::k403Forbidden,
                               "Conflict-of-interest policy prevents requester from deciding their own request.",
                               "ERR_CONFLICT_OF_INTEREST"));
            return;
        }

        const int currentStep = rows[0]["current_step_order"].as<int>();
        const std::string decId = drogon::utils::getUuid();
        client->execSqlSync(
            "INSERT INTO approval_decisions (id, request_id, step_order, decision, actor_username, actor_name, comment) "
            "VALUES ($1, $2, $3, $4, $5, $6, $7)",
            decId, requestId, currentStep, decision, actor, actorName, comment);

        client->execSqlSync(
            "UPDATE approval_steps SET status = $1 WHERE request_id = $2 AND step_order = $3",
            decision, requestId, currentStep);

        Json::Value out;
        out["requestId"] = requestId;
        out["decision"] = decision;
        out["stepOrder"] = currentStep;
        callback(drogon::HttpResponse::newHttpJsonResponse(out));
    } catch (const drogon::orm::DrogonDbException& ex) {
        callback(jsonError(drogon::k500InternalServerError, ex.base().what()));
    }
}

} // namespace uems::infinity
