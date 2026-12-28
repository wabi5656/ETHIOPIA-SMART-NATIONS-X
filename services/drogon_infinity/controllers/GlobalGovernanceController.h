#pragma once

#include <drogon/HttpController.h>

namespace uems::infinity {

class GlobalGovernanceController : public drogon::HttpController<GlobalGovernanceController> {
public:
    METHOD_LIST_BEGIN
    ADD_METHOD_TO(GlobalGovernanceController::health, "/api/v1/health", drogon::Get);
    ADD_METHOD_TO(GlobalGovernanceController::evaluatePermission, "/api/global-gov/grants/evaluate", drogon::Post);
    ADD_METHOD_TO(GlobalGovernanceController::decideApproval, "/api/global-gov/approvals/{id}/decide", drogon::Post);
    METHOD_LIST_END

    void health(const drogon::HttpRequestPtr& req,
                std::function<void(const drogon::HttpResponsePtr&)>&& callback);

    void evaluatePermission(const drogon::HttpRequestPtr& req,
                            std::function<void(const drogon::HttpResponsePtr&)>&& callback);

    void decideApproval(const drogon::HttpRequestPtr& req,
                        std::function<void(const drogon::HttpResponsePtr&)>&& callback,
                        std::string requestId);
};

} // namespace uems::infinity
