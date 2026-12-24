// 桌面微博 · C++ 原生版（C++17 + Win32 + WebView2）
// C++ 负责窗口、WebView2 宿主、WinHTTP 网络请求（直连 api.weibo.com / 大模型）、文件选择与截图；
// 前端页面位于 web/，负责现代 UI 与业务逻辑。所有微博请求都从本进程直连微博服务器，不使用演示数据冒充真实数据。
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <objbase.h>
#include <shlobj.h>
#include <shellapi.h>
#include <shlwapi.h>
#include <commdlg.h>
#include <winhttp.h>
#include <thread>
#include <atomic>
#include <string>
#include <vector>
#include <map>
#include <fstream>
#include <sstream>
#include <algorithm>
#include <cstdio>
#include "WebView2.h"

#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "shlwapi.lib")
#pragma comment(lib, "comdlg32.lib")

#ifndef WM_APP_DONE
#define WM_APP_DONE (WM_APP + 21)
#endif

static HWND g_hwnd = nullptr;
static ICoreWebView2Controller* g_ctrl = nullptr;
static ICoreWebView2* g_wv = nullptr;
static std::wstring g_exeDir, g_webIndex, g_shotPath, g_startPage, g_startTheme;
static int g_shotDelay = 3000;
static bool g_navDone = false;
static DWORD g_navTick = 0;
static bool g_shotTaken = false;
static HICON g_icon = nullptr;

// ---------------- UTF-8 / UTF-16 ----------------
static std::wstring U8ToW(const std::string& s) {
    if (s.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0);
    std::wstring w(n, 0);
    MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), w.data(), n);
    return w;
}
static std::string WToU8(const std::wstring& w) {
    if (w.empty()) return "";
    int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr);
    std::string s(n, 0);
    WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), s.data(), n, nullptr, nullptr);
    return s;
}
static std::string JsonEscape(const std::string& s) {
    std::string o; o.reserve(s.size() + 16);
    for (unsigned char c : s) {
        switch (c) {
            case '"': o += "\\\""; break;
            case '\\': o += "\\\\"; break;
            case '\n': o += "\\n"; break;
            case '\r': o += "\\r"; break;
            case '\t': o += "\\t"; break;
            case '\b': o += "\\b"; break;
            case '\f': o += "\\f"; break;
            default:
                if (c < 0x20) { char buf[8]; snprintf(buf, sizeof(buf), "\\u%04x", c); o += buf; }
                else o += (char)c;
        }
    }
    return o;
}

// ---------------- 极简 JSON 解析（只用于解析前端消息） ----------------
struct JVal {
    enum Type { NUL, BOOL, NUM, STR, ARR, OBJ } type = NUL;
    bool b = false;
    double num = 0;
    std::string str;
    std::vector<JVal> arr;
    std::map<std::string, JVal> obj;
    const JVal* get(const std::string& k) const {
        if (type != OBJ) return nullptr;
        auto it = obj.find(k);
        return it == obj.end() ? nullptr : &it->second;
    }
    std::string s(const std::string& k, const std::string& def = "") const {
        const JVal* v = get(k);
        return (v && v->type == STR) ? v->str : def;
    }
};

struct JParser {
    const std::string& t; size_t i = 0;
    explicit JParser(const std::string& s) : t(s) {}
    void ws() { while (i < t.size() && (t[i] == ' ' || t[i] == '\n' || t[i] == '\r' || t[i] == '\t')) i++; }
    static void utf8(std::string& o, unsigned cp) {
        if (cp < 0x80) o += (char)cp;
        else if (cp < 0x800) { o += (char)(0xC0 | (cp >> 6)); o += (char)(0x80 | (cp & 0x3F)); }
        else if (cp < 0x10000) { o += (char)(0xE0 | (cp >> 12)); o += (char)(0x80 | ((cp >> 6) & 0x3F)); o += (char)(0x80 | (cp & 0x3F)); }
        else { o += (char)(0xF0 | (cp >> 18)); o += (char)(0x80 | ((cp >> 12) & 0x3F)); o += (char)(0x80 | ((cp >> 6) & 0x3F)); o += (char)(0x80 | (cp & 0x3F)); }
    }
    std::string parseStr() {
        std::string o;
        if (i >= t.size() || t[i] != '"') return o;
        i++;
        while (i < t.size()) {
            char c = t[i++];
            if (c == '"') break;
            if (c == '\\' && i < t.size()) {
                char e = t[i++];
                switch (e) {
                    case 'n': o += '\n'; break;
                    case 'r': o += '\r'; break;
                    case 't': o += '\t'; break;
                    case 'b': o += '\b'; break;
                    case 'f': o += '\f'; break;
                    case 'u': {
                        if (i + 4 <= t.size()) {
                            unsigned cp = 0;
                            for (int k = 0; k < 4; k++) { char h = t[i + k]; cp <<= 4; cp |= (h >= '0' && h <= '9') ? h - '0' : (h >= 'a' && h <= 'f') ? h - 'a' + 10 : (h >= 'A' && h <= 'F') ? h - 'A' + 10 : 0; }
                            i += 4;
                            if (cp >= 0xD800 && cp <= 0xDBFF && i + 6 <= t.size() && t[i] == '\\' && t[i + 1] == 'u') {
                                unsigned lo = 0; for (int k = 0; k < 4; k++) { char h = t[i + 2 + k]; lo <<= 4; lo |= (h >= '0' && h <= '9') ? h - '0' : (h >= 'a' && h <= 'f') ? h - 'a' + 10 : (h >= 'A' && h <= 'F') ? h - 'A' + 10 : 0; }
                                cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00); i += 6;
                            }
                            utf8(o, cp);
                        }
                        break;
                    }
                    default: o += e;
                }
            } else o += c;
        }
        return o;
    }
    JVal parseVal() {
        ws();
        JVal v;
        if (i >= t.size()) return v;
        char c = t[i];
        if (c == '"') { v.type = JVal::STR; v.str = parseStr(); return v; }
        if (c == '{') {
            v.type = JVal::OBJ; i++;
            while (i < t.size()) {
                ws(); if (i < t.size() && t[i] == '}') { i++; break; }
                std::string k = parseStr();
                ws(); if (i < t.size() && t[i] == ':') i++;
                v.obj[k] = parseVal();
                ws(); if (i < t.size() && t[i] == ',') { i++; continue; }
                if (i < t.size() && t[i] == '}') { i++; break; }
                if (i >= t.size()) break;
            }
            return v;
        }
        if (c == '[') {
            v.type = JVal::ARR; i++;
            while (i < t.size()) {
                ws(); if (i < t.size() && t[i] == ']') { i++; break; }
                v.arr.push_back(parseVal());
                ws(); if (i < t.size() && t[i] == ',') { i++; continue; }
                if (i < t.size() && t[i] == ']') { i++; break; }
                if (i >= t.size()) break;
            }
            return v;
        }
        if (c == 't' && t.compare(i, 4, "true") == 0) { v.type = JVal::BOOL; v.b = true; i += 4; return v; }
        if (c == 'f' && t.compare(i, 5, "false") == 0) { v.type = JVal::BOOL; v.b = false; i += 5; return v; }
        if (c == 'n' && t.compare(i, 4, "null") == 0) { v.type = JVal::NUL; i += 4; return v; }
        size_t st = i;
        while (i < t.size() && (t[i] == '-' || t[i] == '+' || t[i] == '.' || t[i] == 'e' || t[i] == 'E' || (t[i] >= '0' && t[i] <= '9'))) i++;
        v.type = JVal::NUM; try { v.num = std::stod(t.substr(st, i - st)); } catch (...) {}
        return v;
    }
};

// ---------------- WinHTTP ----------------
struct HttpResult { bool ok = false; int status = 0; std::string body; std::string error; };

static HttpResult HttpSend(const std::wstring& url, const std::wstring& method, const std::string& body, const std::wstring& contentType, const std::wstring& extraHeaders = L"") {
    HttpResult r;
    URL_COMPONENTS uc{}; uc.dwStructSize = sizeof(uc);
    wchar_t host[256] = {0}, path[4096] = {0};
    uc.lpszHostName = host; uc.dwHostNameLength = 256;
    uc.lpszUrlPath = path; uc.dwUrlPathLength = 4096;
    if (!WinHttpCrackUrl(url.c_str(), (DWORD)url.size(), 0, &uc)) { r.error = "URL 格式不正确"; return r; }
    std::wstring fullPath = path;
    if (uc.lpszExtraInfo && uc.dwExtraInfoLength > 0) fullPath.append(uc.lpszExtraInfo, uc.dwExtraInfoLength);
    HINTERNET hSession = WinHttpOpen(L"DesktopWeiboCPP/3.2 (C++ Win32)", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!hSession) hSession = WinHttpOpen(L"DesktopWeiboCPP/3.2 (C++ Win32)", WINHTTP_ACCESS_TYPE_NO_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    if (!hSession) { r.error = "无法初始化 WinHTTP"; return r; }
    WinHttpSetTimeouts(hSession, 15000, 15000, 20000, 25000);
    HINTERNET hConnect = WinHttpConnect(hSession, host, uc.nPort, 0);
    if (!hConnect) { r.error = "无法连接服务器"; WinHttpCloseHandle(hSession); return r; }
    DWORD flags = (uc.nScheme == INTERNET_SCHEME_HTTPS) ? WINHTTP_FLAG_SECURE : 0;
    HINTERNET hReq = WinHttpOpenRequest(hConnect, method.c_str(), fullPath.c_str(), nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, flags);
    if (!hReq) { r.error = "无法创建 HTTP 请求"; WinHttpCloseHandle(hConnect); WinHttpCloseHandle(hSession); return r; }
    std::wstring headers = L"Accept: application/json, text/plain, */*\r\n";
    if (!contentType.empty()) headers += L"Content-Type: " + contentType + L"\r\n";
    headers += extraHeaders;
    const void* data = body.empty() ? WINHTTP_NO_REQUEST_DATA : (const void*)body.data();
    DWORD dataLen = (DWORD)body.size();
    BOOL sent = WinHttpSendRequest(hReq, headers.c_str(), (DWORD)headers.size(), (LPVOID)data, dataLen, dataLen, 0);
    if (sent) sent = WinHttpReceiveResponse(hReq, nullptr);
    if (!sent) {
        DWORD e = GetLastError();
        r.error = "网络请求失败（WinHTTP 错误 " + std::to_string(e) + "）";
    } else {
        DWORD status = 0, slen = sizeof(status);
        WinHttpQueryHeaders(hReq, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_HEADER_NAME_BY_INDEX, &status, &slen, WINHTTP_NO_HEADER_INDEX);
        r.status = (int)status;
        DWORD avail = 0;
        while (WinHttpQueryDataAvailable(hReq, &avail) && avail > 0) {
            std::string chunk(avail, 0);
            DWORD read = 0;
            if (!WinHttpReadData(hReq, chunk.data(), avail, &read) || read == 0) break;
            chunk.resize(read);
            r.body += chunk;
            if (r.body.size() > 8 * 1024 * 1024) break;
        }
        r.ok = true;
    }
    WinHttpCloseHandle(hReq); WinHttpCloseHandle(hConnect); WinHttpCloseHandle(hSession);
    return r;
}

// ---------------- 桥接回复 ----------------
struct ResultMsg { std::wstring json; };

static void PostResultJson(const std::string& json) {
    if (!g_hwnd) return;
    auto* p = new ResultMsg{U8ToW(json)};
    if (!PostMessageW(g_hwnd, WM_APP_DONE, 0, (LPARAM)p)) delete p;
}
static std::string RespOk(const std::string& id, int status, const std::string& body) {
    return "{\"id\":\"" + JsonEscape(id) + "\",\"ok\":true,\"status\":" + std::to_string(status) + ",\"body\":\"" + JsonEscape(body) + "\"}";
}
static std::string RespErr(const std::string& id, const std::string& err) {
    return "{\"id\":\"" + JsonEscape(id) + "\",\"ok\":false,\"error\":\"" + JsonEscape(err) + "\"}";
}

static std::string Boundary() {
    ULONGLONG t = GetTickCount64();
    return "----DesktopWeibo" + std::to_string(t);
}

static HttpResult UploadMultipart(const std::string& urlU8, const std::string& token, const std::string& statusText, const std::string& filePathU8) {
    HttpResult r;
    FILE* fp = nullptr;
    _wfopen_s(&fp, U8ToW(filePathU8).c_str(), L"rb");
    if (!fp) { r.error = "无法读取图片文件：" + filePathU8; return r; }
    fseek(fp, 0, SEEK_END); long fsz = ftell(fp); fseek(fp, 0, SEEK_SET);
    std::vector<char> bytes(fsz > 0 ? (size_t)fsz : 0);
    if (!bytes.empty()) { size_t got = fread(bytes.data(), 1, bytes.size(), fp); (void)got; }
    fclose(fp);
    std::string b = Boundary();
    std::string body;
    auto addField = [&](const std::string& name, const std::string& value) {
        body += "--" + b + "\r\nContent-Disposition: form-data; name=\"" + name + "\"\r\n\r\n" + value + "\r\n";
    };
    addField("access_token", token);
    addField("status", statusText);
    std::string ext = "jpg";
    size_t dot = filePathU8.find_last_of('.');
    if (dot != std::string::npos) { std::string e = filePathU8.substr(dot + 1); for (auto& c : e) c = (char)tolower(c); if (e == "png" || e == "gif" || e == "webp" || e == "bmp" || e == "jpeg" || e == "jpg") ext = e; }
    std::string mime = ext == "png" ? "image/png" : ext == "gif" ? "image/gif" : ext == "webp" ? "image/webp" : "image/jpeg";
    body += "--" + b + "\r\nContent-Disposition: form-data; name=\"pic\"; filename=\"image." + ext + "\"\r\nContent-Type: " + mime + "\r\n\r\n";
    body.append(bytes.data(), bytes.size());
    body += "\r\n--" + b + "--\r\n";
    return HttpSend(U8ToW(urlU8), L"POST", body, U8ToW("multipart/form-data; boundary=" + b));
}

static std::string PickImages() {
    std::vector<wchar_t> buf(65536, 0);
    OPENFILENAMEW ofn{}; ofn.lStructSize = sizeof(ofn); ofn.hwndOwner = g_hwnd;
    ofn.lpstrFilter = L"图片文件\0*.jpg;*.jpeg;*.png;*.webp;*.bmp;*.gif\0所有文件\0*.*\0";
    ofn.lpstrFile = buf.data(); ofn.nMaxFile = (DWORD)buf.size();
    ofn.Flags = OFN_ALLOWMULTISELECT | OFN_EXPLORER | OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST;
    ofn.lpstrTitle = L"选择图片（最多 9 张，真实上传到微博）";
    if (!GetOpenFileNameW(&ofn)) return "{\"ok\":false,\"canceled\":true,\"paths\":[]}";
    std::vector<std::wstring> paths;
    wchar_t* p = buf.data();
    std::wstring first = p; p += first.size() + 1;
    if (*p == 0) paths.push_back(first);
    else {
        while (*p) {
            std::wstring name = p; p += name.size() + 1;
            paths.push_back(first + L"\\" + name);
            if (paths.size() >= 9) break;
        }
    }
    std::string out = "{\"ok\":true,\"paths\":[";
    for (size_t i = 0; i < paths.size(); i++) { if (i) out += ","; out += "\"" + JsonEscape(WToU8(paths[i])) + "\""; }
    out += "]}";
    return out;
}

static std::string AppEnvJson() {
    auto envStr = [](const wchar_t* name) {
        wchar_t buf[2048]; DWORD n = GetEnvironmentVariableW(name, buf, 2048);
        return n > 0 ? WToU8(std::wstring(buf, n)) : std::string();
    };
    std::wstring dataDir = g_exeDir + L"\\data";
    CreateDirectoryW(dataDir.c_str(), nullptr);
    std::string o = "{";
    o += "\"version\":\"3.2.0\",";
    o += "\"dataDir\":\"" + JsonEscape(WToU8(dataDir)) + "\",";
    o += "\"webDir\":\"" + JsonEscape(WToU8(g_exeDir + L"\\web")) + "\",";
    o += "\"env\":{";
    o += "\"WB_API_BASE\":\"" + JsonEscape(envStr(L"WB_API_BASE")) + "\",";
    o += "\"WB_OAUTH_AUTHORIZE_URL\":\"" + JsonEscape(envStr(L"WB_OAUTH_AUTHORIZE_URL")) + "\",";
    o += "\"WB_OAUTH_TOKEN_URL\":\"" + JsonEscape(envStr(L"WB_OAUTH_TOKEN_URL")) + "\",";
    o += "\"WB_MOCK_TOKEN\":\"" + JsonEscape(envStr(L"WB_MOCK_TOKEN")) + "\",";
    o += "\"WB_MOCK_UID\":\"" + JsonEscape(envStr(L"WB_MOCK_UID")) + "\",";
    o += "\"WB_MOCK_AI_BASE\":\"" + JsonEscape(envStr(L"WB_MOCK_AI_BASE")) + "\",";
    o += "\"WB_MOCK_AI_KEY\":\"" + JsonEscape(envStr(L"WB_MOCK_AI_KEY")) + "\",";
    o += "\"WB_MOCK_AI_MODEL\":\"" + JsonEscape(envStr(L"WB_MOCK_AI_MODEL")) + "\",";
    o += "\"WB_TEST_ACTIONS\":\"" + JsonEscape(envStr(L"WB_TEST_ACTIONS")) + "\"";
    o += "}}";
    return o;
}

// ---------------- 截图 ----------------
static void DoCapture();

class CaptureHandler : public ICoreWebView2CapturePreviewCompletedHandler {
    std::atomic<ULONG> ref{1};
    IStream* stream; std::wstring path;
public:
    CaptureHandler(IStream* s, const std::wstring& p) : stream(s), path(p) { stream->AddRef(); }
    ~CaptureHandler() { if (stream) stream->Release(); }
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_ICoreWebView2CapturePreviewCompletedHandler) { *ppv = static_cast<ICoreWebView2CapturePreviewCompletedHandler*>(this); AddRef(); return S_OK; }
        *ppv = nullptr; return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++ref; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG c = --ref; if (!c) delete this; return c; }
    HRESULT STDMETHODCALLTYPE Invoke(HRESULT result) override {
        if (SUCCEEDED(result) && stream) {
            STATSTG st{}; stream->Stat(&st, STATFLAG_NONAME);
            LARGE_INTEGER zero{}; stream->Seek(zero, STREAM_SEEK_SET, nullptr);
            std::vector<char> buf((size_t)st.cbSize.QuadPart);
            ULONG read = 0;
            if (!buf.empty() && SUCCEEDED(stream->Read(buf.data(), (ULONG)buf.size(), &read))) {
                FILE* fp = nullptr;
                _wfopen_s(&fp, path.c_str(), L"wb");
                if (fp) { fwrite(buf.data(), 1, read, fp); fclose(fp); }
            }
        }
        PostQuitMessage(0);
        return S_OK;
    }
};

static void DoCapture() {
    if (!g_wv || g_shotPath.empty() || g_shotTaken) return;
    g_shotTaken = true;
    IStream* stream = nullptr;
    if (SUCCEEDED(CreateStreamOnHGlobal(nullptr, TRUE, &stream)) && stream) {
        auto* h = new CaptureHandler(stream, g_shotPath);
        g_wv->CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, stream, h);
        h->Release(); stream->Release();
    } else PostQuitMessage(0);
}

// ---------------- WebView2 回调 ----------------
class MsgHandler : public ICoreWebView2WebMessageReceivedEventHandler {
    std::atomic<ULONG> ref{1};
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_ICoreWebView2WebMessageReceivedEventHandler) { *ppv = static_cast<ICoreWebView2WebMessageReceivedEventHandler*>(this); AddRef(); return S_OK; }
        *ppv = nullptr; return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++ref; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG c = --ref; if (!c) delete this; return c; }
    HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2* sender, ICoreWebView2WebMessageReceivedEventArgs* args) override;
};

class NavHandler : public ICoreWebView2NavigationCompletedEventHandler {
    std::atomic<ULONG> ref{1};
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_ICoreWebView2NavigationCompletedEventHandler) { *ppv = static_cast<ICoreWebView2NavigationCompletedEventHandler*>(this); AddRef(); return S_OK; }
        *ppv = nullptr; return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++ref; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG c = --ref; if (!c) delete this; return c; }
    HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2*, ICoreWebView2NavigationCompletedEventArgs* args) override {
        BOOL ok = FALSE; args->get_IsSuccess(&ok);
        g_navDone = true; g_navTick = GetTickCount();
        return S_OK;
    }
};

class NewWinHandler : public ICoreWebView2NewWindowRequestedEventHandler {
    std::atomic<ULONG> ref{1};
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_ICoreWebView2NewWindowRequestedEventHandler) { *ppv = static_cast<ICoreWebView2NewWindowRequestedEventHandler*>(this); AddRef(); return S_OK; }
        *ppv = nullptr; return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++ref; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG c = --ref; if (!c) delete this; return c; }
    HRESULT STDMETHODCALLTYPE Invoke(ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) override {
        LPWSTR uri = nullptr;
        if (args && SUCCEEDED(args->get_Uri(&uri)) && uri) {
            ShellExecuteW(nullptr, L"open", uri, nullptr, nullptr, SW_SHOWNORMAL);
            CoTaskMemFree(uri);
        }
        if (args) args->put_Handled(TRUE);
        return S_OK;
    }
};

HRESULT MsgHandler::Invoke(ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs* args) {
    LPWSTR raw = nullptr;
    if (!args || FAILED(args->TryGetWebMessageAsString(&raw)) || !raw) return S_OK;
    std::string text = WToU8(raw);
    CoTaskMemFree(raw);
    JParser p(text);
    JVal req = p.parseVal();
    std::string id = req.s("id");
    std::string method = req.s("method");
    const JVal* params = req.get("params");
    JVal empty; empty.type = JVal::OBJ;
    if (!params) params = &empty;

    if (method == "appEnv") {
        PostResultJson("{\"id\":\"" + JsonEscape(id) + "\",\"ok\":true,\"body\":" + AppEnvJson() + "}");
        return S_OK;
    }
    if (method == "openUrl") {
        std::wstring url = U8ToW(params->s("url"));
        if (!url.empty()) ShellExecuteW(nullptr, L"open", url.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
        PostResultJson("{\"id\":\"" + JsonEscape(id) + "\",\"ok\":true}");
        return S_OK;
    }
    if (method == "pickImages") {
        PostResultJson("{\"id\":\"" + JsonEscape(id) + "\",\"ok\":true,\"body\":" + PickImages() + "}");
        return S_OK;
    }
    if (method == "quit") {
        PostQuitMessage(0);
        return S_OK;
    }
    if (method == "http") {
        std::string url = params->s("url");
        std::string m = params->s("method", "GET");
        std::string body = params->s("body");
        std::string ct = params->s("contentType", "application/x-www-form-urlencoded");
        std::thread([id, url, m, body, ct]() {
            if (url.empty()) { PostResultJson(RespErr(id, "请求 URL 为空")); return; }
            HttpResult r = HttpSend(U8ToW(url), U8ToW(m), body, U8ToW(ct));
            if (!r.ok) PostResultJson(RespErr(id, r.error));
            else PostResultJson(RespOk(id, r.status, r.body));
        }).detach();
        return S_OK;
    }
    if (method == "upload") {
        std::string url = params->s("url"), token = params->s("token"), status = params->s("status"), file = params->s("filePath");
        std::thread([id, url, token, status, file]() {
            HttpResult r = UploadMultipart(url, token, status, file);
            if (!r.ok) PostResultJson(RespErr(id, r.error));
            else PostResultJson(RespOk(id, r.status, r.body));
        }).detach();
        return S_OK;
    }
    if (method == "httpJson") {
        // 通用 POST JSON（大模型 /chat/completions 用），支持 API Key
        std::string url = params->s("url"), body = params->s("body"), apiKey = params->s("apiKey");
        std::thread([id, url, body, apiKey]() {
            if (url.empty()) { PostResultJson(RespErr(id, "请求 URL 为空")); return; }
            std::wstring extra = apiKey.empty() ? L"" : (L"Authorization: Bearer " + U8ToW(apiKey) + L"\r\n");
            HttpResult r = HttpSend(U8ToW(url), L"POST", body, L"application/json", extra);
            if (!r.ok) PostResultJson(RespErr(id, r.error));
            else PostResultJson(RespOk(id, r.status, r.body));
        }).detach();
        return S_OK;
    }
    PostResultJson(RespErr(id, "未知桥接方法：" + method));
    return S_OK;
}

class CtrlHandler : public ICoreWebView2CreateCoreWebView2ControllerCompletedHandler {
    std::atomic<ULONG> ref{1};
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler) { *ppv = static_cast<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler*>(this); AddRef(); return S_OK; }
        *ppv = nullptr; return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++ref; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG c = --ref; if (!c) delete this; return c; }
    HRESULT STDMETHODCALLTYPE Invoke(HRESULT result, ICoreWebView2Controller* controller) override {
        if (FAILED(result) || !controller) {
            MessageBoxW(g_hwnd, L"创建 WebView2 失败，请确认已安装 Microsoft Edge WebView2 Runtime。", L"桌面微博 C++ 版", MB_ICONERROR);
            PostQuitMessage(1);
            return S_OK;
        }
        g_ctrl = controller;
        g_ctrl->AddRef();
        g_ctrl->get_CoreWebView2(&g_wv);
        RECT rc; GetClientRect(g_hwnd, &rc);
        g_ctrl->put_Bounds(rc);
        g_ctrl->put_IsVisible(TRUE);

        ICoreWebView2Settings* settings = nullptr;
        if (g_wv && SUCCEEDED(g_wv->get_Settings(&settings)) && settings) {
            settings->put_IsScriptEnabled(TRUE);
            settings->put_AreDefaultScriptDialogsEnabled(TRUE);
            settings->put_IsWebMessageEnabled(TRUE);
            settings->put_AreDevToolsEnabled(FALSE);
            settings->put_AreDefaultContextMenusEnabled(FALSE);
            settings->put_IsStatusBarEnabled(FALSE);
            settings->put_IsZoomControlEnabled(FALSE);
            settings->put_IsBuiltInErrorPageEnabled(TRUE);
            settings->Release();
        }
        EventRegistrationToken tok{};
        if (g_wv) {
            g_wv->add_WebMessageReceived(new MsgHandler(), &tok);
            g_wv->add_NavigationCompleted(new NavHandler(), &tok);
            g_wv->add_NewWindowRequested(new NewWinHandler(), &tok);
            std::wstring url = g_webIndex;
            std::replace(url.begin(), url.end(), L'\\', L'/');
            std::wstring full = L"file:///" + url;
            if (!g_startPage.empty()) full += L"?page=" + g_startPage;
            if (!g_startTheme.empty()) full += (full.find(L'?') == std::wstring::npos ? L"?theme=" : L"&theme=") + g_startTheme;
            g_wv->Navigate(full.c_str());
        }
        return S_OK;
    }
};

class EnvHandler : public ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler {
    std::atomic<ULONG> ref{1};
public:
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (riid == IID_IUnknown || riid == IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler) { *ppv = static_cast<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler*>(this); AddRef(); return S_OK; }
        *ppv = nullptr; return E_NOINTERFACE;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++ref; }
    ULONG STDMETHODCALLTYPE Release() override { ULONG c = --ref; if (!c) delete this; return c; }
    HRESULT STDMETHODCALLTYPE Invoke(HRESULT result, ICoreWebView2Environment* env) override {
        if (FAILED(result) || !env) {
            MessageBoxW(g_hwnd, L"WebView2 环境初始化失败，请安装 Microsoft Edge WebView2 Runtime。", L"桌面微博 C++ 版", MB_ICONERROR);
            PostQuitMessage(1);
            return S_OK;
        }
        env->CreateCoreWebView2Controller(g_hwnd, new CtrlHandler());
        return S_OK;
    }
};

typedef HRESULT (STDAPICALLTYPE *CreateEnvFn)(PCWSTR, PCWSTR, ICoreWebView2EnvironmentOptions*, ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler*);

static bool StartWebView() {
    HMODULE loader = LoadLibraryW(L"WebView2Loader.dll");
    if (!loader) {
        std::wstring p = g_exeDir + L"\\WebView2Loader.dll";
        loader = LoadLibraryW(p.c_str());
    }
    if (!loader) {
        MessageBoxW(g_hwnd, L"找不到 WebView2Loader.dll，请把 WebView2Loader.dll 放在 DesktopWeiboCPP.exe 同目录。", L"桌面微博 C++ 版", MB_ICONERROR);
        return false;
    }
    auto fn = (CreateEnvFn)GetProcAddress(loader, "CreateCoreWebView2EnvironmentWithOptions");
    if (!fn) { MessageBoxW(g_hwnd, L"WebView2Loader.dll 版本不匹配。", L"桌面微博 C++ 版", MB_ICONERROR); return false; }
    wchar_t localApp[1024]; GetEnvironmentVariableW(L"LOCALAPPDATA", localApp, 1024);
    std::wstring udf = std::wstring(localApp) + L"\\DesktopWeiboCPP\\webview2";
    // 递归创建目录
    for (size_t pos = 0; (pos = udf.find(L'\\', pos + 1)) != std::wstring::npos; ) CreateDirectoryW(udf.substr(0, pos).c_str(), nullptr);
    CreateDirectoryW(udf.c_str(), nullptr);
    HRESULT hr = fn(nullptr, udf.c_str(), nullptr, new EnvHandler());
    if (FAILED(hr)) { MessageBoxW(g_hwnd, L"调用 WebView2 失败，请确认已安装 WebView2 Runtime。", L"桌面微博 C++ 版", MB_ICONERROR); return false; }
    return true;
}

// ---------------- 窗口过程 ----------------
static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    switch (msg) {
        case WM_SIZE:
            if (g_ctrl) { RECT rc; GetClientRect(hwnd, &rc); g_ctrl->put_Bounds(rc); }
            return 0;
        case WM_APP_DONE: {
            auto* p = (ResultMsg*)lp;
            if (p) {
                if (g_wv) g_wv->PostWebMessageAsJson(p->json.c_str());
                delete p;
            }
            return 0;
        }
        case WM_TIMER:
            if (wp == 1) {
                if (g_navDone && !g_shotPath.empty() && GetTickCount() - g_navTick >= (DWORD)g_shotDelay) { KillTimer(hwnd, 1); DoCapture(); }
            }
            return 0;
        case WM_GETMINMAXINFO: {
            auto* mmi = (MINMAXINFO*)lp; mmi->ptMinTrackSize.x = 1020; mmi->ptMinTrackSize.y = 660; return 0;
        }
        case WM_CLOSE:
            if (g_shotPath.empty()) {
                if (MessageBoxW(hwnd, L"确定退出桌面微博？", L"桌面微博 C++ 版", MB_YESNO | MB_ICONQUESTION) != IDYES) return 0;
            }
            DestroyWindow(hwnd);
            return 0;
        case WM_DESTROY:
            if (g_ctrl) { g_ctrl->Close(); g_ctrl->Release(); g_ctrl = nullptr; }
            if (g_wv) { g_wv->Release(); g_wv = nullptr; }
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

static std::wstring ExeDir() {
    wchar_t buf[2048]; DWORD n = GetModuleFileNameW(nullptr, buf, 2048);
    std::wstring p(buf, n);
    size_t pos = p.find_last_of(L'\\');
    return pos == std::wstring::npos ? L"." : p.substr(0, pos);
}

int WINAPI WinMain(HINSTANCE hInst, HINSTANCE, LPSTR lpCmd, int nShow) {
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    g_exeDir = ExeDir();
    std::wstring webDir = g_exeDir + L"\\web";
    {
        // 解析 --web / --shot / --shot-delay / --page
        int argc = 0; LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
        for (int i = 1; i < argc; i++) {
            std::wstring a = argv[i];
            auto next = [&]() -> std::wstring { return (i + 1 < argc) ? argv[++i] : L""; };
            if (a == L"--web") webDir = next();
            else if (a == L"--shot") g_shotPath = next();
            else if (a == L"--shot-delay") { try { g_shotDelay = std::stoi(next()); } catch (...) {} }
            else if (a == L"--page") g_startPage = next();
            else if (a == L"--theme") g_startTheme = next();
        }
        if (argv) LocalFree(argv);
    }
    if (!webDir.empty() && webDir[0] != L'\\' && !(webDir.size() > 1 && webDir[1] == L':')) webDir = g_exeDir + L"\\" + webDir;
    g_webIndex = webDir + L"\\index.html";
    if (GetFileAttributesW(g_webIndex.c_str()) == INVALID_FILE_ATTRIBUTES) {
        // 开发目录：exe 在 cpp/build 下，页面在 ../web
        std::wstring alt = g_exeDir + L"\\..\\web\\index.html";
        if (GetFileAttributesW(alt.c_str()) != INVALID_FILE_ATTRIBUTES) { g_webIndex = alt; }
    }
    if (GetFileAttributesW(g_webIndex.c_str()) == INVALID_FILE_ATTRIBUTES) {
        MessageBoxW(nullptr, (L"找不到前端页面：" + g_webIndex).c_str(), L"桌面微博 C++ 版", MB_ICONERROR);
        return 1;
    }
    SetDllDirectoryW(g_exeDir.c_str());
    HINSTANCE hi = GetModuleHandleW(nullptr);
    WNDCLASSEXW wc{}; wc.cbSize = sizeof(wc); wc.lpfnWndProc = WndProc; wc.hInstance = hi;
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW); wc.hbrBackground = CreateSolidBrush(RGB(242, 244, 248));
    wc.lpszClassName = L"DesktopWeiboCPPWindow"; wc.hIcon = g_icon;
    RegisterClassExW(&wc);
    RECT rc{0, 0, 1280, 840};
    AdjustWindowRect(&rc, WS_OVERLAPPEDWINDOW, FALSE);
    int w = rc.right - rc.left, h = rc.bottom - rc.top;
    int sw = GetSystemMetrics(SM_CXSCREEN), sh = GetSystemMetrics(SM_CYSCREEN);
    g_hwnd = CreateWindowExW(0, wc.lpszClassName, L"桌面微博 · C++ 原生版 3.2", WS_OVERLAPPEDWINDOW, (sw - w) / 2, (sh - h) / 2, w, h, nullptr, nullptr, hi, nullptr);
    if (!g_hwnd) return 1;
    ShowWindow(g_hwnd, g_shotPath.empty() ? nShow : SW_SHOWNOACTIVATE);
    UpdateWindow(g_hwnd);
    if (!StartWebView()) return 1;
    if (!g_shotPath.empty()) SetTimer(g_hwnd, 1, 120, nullptr);
    MSG msg;
    while (GetMessageW(&msg, nullptr, 0, 0)) { TranslateMessage(&msg); DispatchMessageW(&msg); }
    CoUninitialize();
    return 0;
}