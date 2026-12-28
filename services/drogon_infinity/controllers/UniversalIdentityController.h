#pragma once

#include <drogon/HttpController.h>

namespace uems::infinity {

class UniversalIdentityController : public drogon::HttpController<UniversalIdentityController> {
public:
    METHOD_LIST_BEGIN
    ADD_METHOD_TO(UniversalIdentityController::registerInstitution, "/api/infinity/institutions", drogon::Post);
    ADD_METHOD_TO(UniversalIdentityController::registerTerritorialUnit, "/api/infinity/territorial-units", drogon::Post);
    ADD_METHOD_TO(UniversalIdentityController::registerEmployee, "/api/infinity/employees", drogon::Post);
    ADD_METHOD_TO(UniversalIdentityController::lookupEmployee, "/api/infinity/employees/lookup/{code}", drogon::Get);
    ADD_METHOD_TO(UniversalIdentityController::saveSmartMarks, "/api/infinity/smart-marks/save-batch", drogon::Post);
    METHOD_LIST_END

    void registerInstitution(const drogon::HttpRequestPtr& req,
                             std::function<void(const drogon::HttpResponsePtr&)>&& callback);

    void registerTerritorialUnit(const drogon::HttpRequestPtr& req,
                                 std::function<void(const drogon::HttpResponsePtr&)>&& callback);

    void registerEmployee(const drogon::HttpRequestPtr& req,
                          std::function<void(const drogon::HttpResponsePtr&)>&& callback);

    void lookupEmployee(const drogon::HttpRequestPtr& req,
                        std::function<void(const drogon::HttpResponsePtr&)>&& callback,
                        std::string code);

    void saveSmartMarks(const drogon::HttpRequestPtr& req,
                        std::function<void(const drogon::HttpResponsePtr&)>&& callback);
};

} // namespace uems::infinity
