package et.gov.esnx

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import et.gov.esnx.data.EsnxOfflineDbHelper
import et.gov.esnx.data.OfflineMaterialRow
import et.gov.esnx.data.OfflineOutboxRow
import et.gov.esnx.data.OfflinePassportRow
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

data class ServiceDirectoryItem(
    val id: String,
    val code: String,
    val title: String,
    val sector: String,
    val sourceLabel: String
)

data class ServerHealthSummary(
    val apiStatus: String,
    val dbEngine: String,
    val storageStatus: String,
    val activeWsUsers: Int,
    val uptimeSeconds: Int
)

private data class AndroidLocaleStrings(
    val appTitle: String,
    val tagline: String,
    val founder: String,
    val identityTab: String,
    val uemsTab: String,
    val passportTab: String,
    val callxTab: String,
    val serverTab: String,
    val syncing: String,
    val faydaNotice: String,
    val passportNotice: String,
    val callxNotice: String,
    val serverHealthy: String,
    val queueOfflineBtn: String,
    val syncOutboxBtn: String
)

private fun stringsFor(lang: String): AndroidLocaleStrings = when (lang) {
    "en" -> AndroidLocaleStrings(
        appTitle = "ETHIOPIA SMART NATIONS X (ESN-X)",
        tagline = "ONE NATIONAL ID – ONE EDUCATION PASSPORT – ONE COMMUNICATION SYSTEM",
        founder = "Project Owner & Creator: Barsiisaa Mitiku Mamo Nagari",
        identityTab = "National ID",
        uemsTab = "UEMS X / NSID",
        passportTab = "Passport",
        callxTab = "Smart Call X",
        serverTab = "Server Status",
        syncing = "Syncing ESN-X National Server...",
        faydaNotice = "DEMO / TEST VERIFIED ONLY until authorized Fayda API credentials (FAYDA_API_URL, FAYDA_CLIENT_ID) are configured. Temporary IDs (TMP-ET / TMP-ESN) supported.",
        passportNotice = "W3C-compatible Global Education Passport (KG to PhD). QR verification codes never expose PII. Receiving institutions determine international recognition.",
        callxNotice = "ETHIOPIA SMART CALL X uses WebRTC & WebSocket (/ws). Remote voice/video calling does NOT work offline, and SIM/PSTN dialing requires a licensed Telecom SIP Gateway.",
        serverHealthy = "Cloud API & Database",
        queueOfflineBtn = "Queue Offline Message",
        syncOutboxBtn = "Sync Outbox"
    )
    "am" -> AndroidLocaleStrings(
        appTitle = "ኢትዮጵያ ስማርት ኔሽን X (ESN-X)",
        tagline = "አንድ ብሔራዊ መታወቂያ – አንድ የትምህርት ፓስፖርት – አንድ የግንኙነት ሥርዓት",
        founder = "የፕሮጀክቱ ባለቤትና ፈጣሪ፡ በርሲሳ ምትኩ ማሞ ነጋሪ",
        identityTab = "ብሔራዊ መታወቂያ",
        uemsTab = "UEMS X / NSID",
        passportTab = "ፓስፖርት",
        callxTab = "ስማርት ኮል X",
        serverTab = "የሰርቨር ሁኔታ",
        syncing = "ከESN-X ብሔራዊ ሰርቨር ጋር በማመሳሰል ላይ...",
        faydaNotice = "የፋይዳ ኤፒአይ ምስክር ወረቀቶች እስኪዋቀሩ ድረስ DEMO / TEST VERIFIED ONLY ነው። ጊዜያዊ መታወቂያ (TMP-ET / TMP-ESN) ይደገፋል።",
        passportNotice = "ከKG እስከ PhD የትምህርት ፓስፖርት። የQR ማረጋገጫ ኮዶች የግል መረጃ አያካትቱም። ዓለም አቀፍ እውቅና የሚወሰነው በተቀባይ ተቋማት ነው።",
        callxNotice = "ETHIOPIA SMART CALL X በWebRTC እና WebSocket (/ws) ይሰራል። የርቀት ድምጽ/ቪዲዮ ጥሪ ያለ ኢንተርኔት አይሰራም፤ መደበኛ SIM/PSTN ጥሪ የቴሌኮም SIP ጌትዌይ ይፈልጋል።",
        serverHealthy = "ክላውድ ኤፒአይ እና ዳታቤዝ",
        queueOfflineBtn = "ከመስመር ውጭ መልዕክት አስቀምጥ",
        syncOutboxBtn = "መልዕክቶችን አመሳስል"
    )
    else -> AndroidLocaleStrings( // Primary default: Afaan Oromoo (Wallaga Lixaa / Western Oromo)
        appTitle = "Itoophiyaa Ismaart Neeshin X (ESN-X)",
        tagline = "EENYUMMAA BIYYAALESSAA TOKKO – PAASPOORTII BARNOOTAA TOKKO – SIRNA QUUNNAMTII TOKKO",
        founder = "Abbaa Pirojektii fi Uumaa: Barsiisaa Mitiku Mamo Nagari",
        identityTab = "Eenyummaa",
        uemsTab = "UEMS X / NSID",
        passportTab = "Paaspoortii",
        callxTab = "Ismaart Kool X",
        serverTab = "Sarvarii",
        syncing = "Sarvara Biyyaalessaa ESN-X wajjin wal-simsiisaa jira...",
        faydaNotice = "Hanga hayyamni Fayda API (FAYDA_API_URL, FAYDA_CLIENT_ID) galutti DEMO / TEST VERIFIED ONLY qofa. Eenyummaan yeroo (TMP-ET / TMP-ESN) ni hojjeta.",
        passportNotice = "Paaspoortii Barnootaa Idil-Addunyaa (KG–PhD). Koodiin mirkaneessaa QR deetaa dhuunfaa hin baasu. Dhaabbileen simatan beekamtii idil-addunyaa murteessu.",
        callxNotice = "ETHIOPIA SMART CALL X WebRTC fi WebSocket (/ws) fayyadama. Bilbilli sagalee/viidiyoo fagoo interneetii malee hin hojjetu; bilbilli SIM/PSTN Telecom SIP Gateway barbaada.",
        serverHealthy = "API fi Kuusaa Deetaa",
        queueOfflineBtn = "Ergaa Oflayinii Kuusi",
        syncOutboxBtn = "Ergaalee Wal-simsiisi"
    )
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                EsnxMobileApp(context = applicationContext)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun EsnxMobileApp(context: Context) {
    val scope = rememberCoroutineScope()
    val offlineDb = remember { EsnxOfflineDbHelper(context) }

    var services by remember { mutableStateOf<List<ServiceDirectoryItem>>(emptyList()) }
    var passports by remember { mutableStateOf<List<OfflinePassportRow>>(emptyList()) }
    var outboxRows by remember { mutableStateOf<List<OfflineOutboxRow>>(emptyList()) }
    var serverHealth by remember { mutableStateOf<ServerHealthSummary?>(null) }
    var activeTab by remember { mutableStateOf(0) }
    var draftRecipient by remember { mutableStateOf("usr_teacher_diriba") }
    var draftMessage by remember { mutableStateOf("") }
    var faydaTestResult by remember { mutableStateOf<String?>(null) }

    // EncryptedSharedPreferences for language preference & encrypted cache flags
    val prefs = remember {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            "esnx_offline_cache",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    var language by remember { mutableStateOf(prefs.getString("preferred_lang", "om") ?: "om") }
    val copy = stringsFor(language)
    var statusMessage by remember { mutableStateOf(copy.syncing) }

    LaunchedEffect(language) {
        scope.launch {
            val loaded = fetchEsnxServices(offlineDb, prefs, language)
            services = loaded.first
            statusMessage = loaded.second
            serverHealth = fetchServerHealth()
            outboxRows = offlineDb.listOutboxMessages()
            if (offlineDb.listPassports().isEmpty()) {
                offlineDb.upsertPassport(
                    OfflinePassportRow(
                        studentUuid = "NSID-ET-DEMO-0001",
                        fullName = "Bontuu Tolasaa",
                        highestLevel = "Grade 12 / Preparatory",
                        verificationCode = "ESNX-QR-DEMO01",
                        payloadJson = "{\"credentialType\":\"GlobalEducationPassport\",\"qrContainsPii\":false}",
                        updatedAt = System.currentTimeMillis()
                    )
                )
            }
            passports = offlineDb.listPassports()
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(copy.appTitle, style = MaterialTheme.typography.titleMedium)
                        Text(copy.tagline, style = MaterialTheme.typography.labelSmall)
                    }
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .padding(16.dp)
                .fillMaxSize()
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("om" to "Afaan Oromoo", "en" to "English", "am" to "አማርኛ").forEach { (code, label) ->
                    FilterChip(
                        selected = language == code,
                        onClick = {
                            language = code
                            prefs.edit().putString("preferred_lang", code).apply()
                        },
                        label = { Text(label) }
                    )
                }
            }

            Spacer(modifier = Modifier.height(4.dp))
            Text(copy.founder, style = MaterialTheme.typography.labelSmall)
            Spacer(modifier = Modifier.height(8.dp))

            ScrollableTabRow(selectedTabIndex = activeTab, edgePadding = 0.dp) {
                Tab(selected = activeTab == 0, onClick = { activeTab = 0 }, text = { Text(copy.identityTab) })
                Tab(selected = activeTab == 1, onClick = { activeTab = 1 }, text = { Text(copy.uemsTab) })
                Tab(selected = activeTab == 2, onClick = { activeTab = 2 }, text = { Text(copy.passportTab) })
                Tab(selected = activeTab == 3, onClick = { activeTab = 3 }, text = { Text(copy.callxTab) })
                Tab(selected = activeTab == 4, onClick = { activeTab = 4 }, text = { Text(copy.serverTab) })
            }

            Spacer(modifier = Modifier.height(10.dp))
            Text(statusMessage, style = MaterialTheme.typography.bodySmall)
            Spacer(modifier = Modifier.height(10.dp))

            when (activeTab) {
                0 -> {
                    Card(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Fayda Gateway & Temporary ID", style = MaterialTheme.typography.titleSmall)
                            Text(copy.faydaNotice, style = MaterialTheme.typography.bodySmall)
                            Button(onClick = {
                                scope.launch {
                                    faydaTestResult = callFaydaDemoVerify("998877665544", prefs.getString("auth_token", null))
                                }
                            }) {
                                Text("Run Fayda Test Verify (Demo)")
                            }
                            if (faydaTestResult != null) {
                                Text(faydaTestResult!!, style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }
                1 -> {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(services) { item ->
                            Card(modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(12.dp)) {
                                    Text(
                                        "${item.code} · ${item.sector.uppercase()} · ${item.sourceLabel}",
                                        style = MaterialTheme.typography.labelSmall
                                    )
                                    Text(item.title, style = MaterialTheme.typography.titleSmall)
                                }
                            }
                        }
                    }
                }
                2 -> {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Card(modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Text(copy.passportNotice, style = MaterialTheme.typography.bodySmall)
                            }
                        }
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(passports) { passport ->
                                Card(modifier = Modifier.fillMaxWidth()) {
                                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Text(passport.fullName, style = MaterialTheme.typography.titleSmall)
                                        Text("UUID: ${passport.studentUuid}", style = MaterialTheme.typography.labelSmall)
                                        Text("Level: ${passport.highestLevel}", style = MaterialTheme.typography.bodySmall)
                                        Text("QR Code (Non-PII): ${passport.verificationCode}", style = MaterialTheme.typography.labelSmall)
                                    }
                                }
                            }
                        }
                    }
                }
                3 -> {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Card(modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("ETHIOPIA SMART CALL X", style = MaterialTheme.typography.titleSmall)
                                Text(copy.callxNotice, style = MaterialTheme.typography.bodySmall)
                                OutlinedTextField(
                                    value = draftMessage,
                                    onValueChange = { draftMessage = it },
                                    label = { Text("Message to $draftRecipient") },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(onClick = {
                                        if (draftMessage.isNotBlank()) {
                                            val row = OfflineOutboxRow(
                                                localId = UUID.randomUUID().toString(),
                                                recipientId = draftRecipient,
                                                body = draftMessage.trim(),
                                                syncStatus = "pending",
                                                createdAt = System.currentTimeMillis()
                                            )
                                            offlineDb.enqueueOutboxMessage(row)
                                            draftMessage = ""
                                            outboxRows = offlineDb.listOutboxMessages()
                                        }
                                    }) {
                                        Text(copy.queueOfflineBtn)
                                    }
                                    OutlinedButton(onClick = {
                                        scope.launch {
                                            syncOfflineOutbox(offlineDb, prefs.getString("auth_token", null))
                                            outboxRows = offlineDb.listOutboxMessages()
                                        }
                                    }) {
                                        Text(copy.syncOutboxBtn)
                                    }
                                }
                            }
                        }
                        LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            items(outboxRows) { msg ->
                                Card(modifier = Modifier.fillMaxWidth()) {
                                    Column(modifier = Modifier.padding(10.dp)) {
                                        Text(
                                            "To: ${msg.recipientId} · Status: ${msg.syncStatus.uppercase()}",
                                            style = MaterialTheme.typography.labelSmall
                                        )
                                        Text(msg.body, style = MaterialTheme.typography.bodySmall)
                                    }
                                }
                            }
                        }
                    }
                }
                else -> {
                    Card(modifier = Modifier.fillMaxWidth()) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(copy.serverHealthy, style = MaterialTheme.typography.titleSmall)
                            if (serverHealth != null) {
                                Text("API: ${serverHealth!!.apiStatus.uppercase()}")
                                Text("DB: ${serverHealth!!.dbEngine}")
                                Text("Storage/Backup: ${serverHealth!!.storageStatus}")
                                Text("Online WS: ${serverHealth!!.activeWsUsers}")
                                Text("Uptime: ${serverHealth!!.uptimeSeconds}s")
                            } else {
                                Text("Offline / SQLite Local Mode Active")
                            }
                        }
                    }
                }
            }
        }
    }
}

private suspend fun fetchEsnxServices(
    db: EsnxOfflineDbHelper,
    prefs: android.content.SharedPreferences,
    lang: String
): Pair<List<ServiceDirectoryItem>, String> = withContext(Dispatchers.IO) {
    try {
        val url = URL("${BuildConfig.ESNX_API_BASE}/esnx/services")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 4000
            readTimeout = 4000
            requestMethod = "GET"
            setRequestProperty("Accept-Language", lang)
        }
        val body = conn.inputStream.bufferedReader().use { it.readText() }
        prefs.edit().putString("services_json", body).apply()
        val parsed = parseServicesJson(body)
        val now = System.currentTimeMillis()
        db.upsertCachedMaterials(
            parsed.map {
                OfflineMaterialRow(
                    id = it.id,
                    title = it.title,
                    sector = it.sector,
                    sourceLabel = it.sourceLabel,
                    updatedAt = now
                )
            }
        )
        val okLabel = when (lang) {
            "en" -> "Live ESN-X server feed (${parsed.size} sectors)"
            "am" -> "የESN-X ቀጥታ ሰርቨር (${parsed.size} ዘርፎች)"
            else -> "Sarvara ESN-X kallattiin (${parsed.size} damee)"
        }
        parsed to okLabel
    } catch (_: Exception) {
        val sqliteRows = db.listCachedMaterials()
        if (sqliteRows.isNotEmpty()) {
            val mapped = sqliteRows.map {
                ServiceDirectoryItem(it.id, it.id.take(8), it.title, it.sector, it.sourceLabel)
            }
            val cacheLabel = when (lang) {
                "en" -> "Offline SQLite Cache (${mapped.size} items)"
                "am" -> "ከመስመር ውጭ SQLite ማህደር (${mapped.size})"
                else -> "Kuusaa Oflayinii SQLite (${mapped.size})"
            }
            mapped to cacheLabel
        } else {
            emptyList<ServiceDirectoryItem>() to "Offline SQLite Empty"
        }
    }
}

private suspend fun fetchServerHealth(): ServerHealthSummary? = withContext(Dispatchers.IO) {
    try {
        val url = URL("${BuildConfig.ESNX_API_BASE}/system/server-status")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 3500
            readTimeout = 3500
            requestMethod = "GET"
        }
        val body = conn.inputStream.bufferedReader().use { it.readText() }
        val root = JSONObject(body)
        val api = root.getJSONObject("apiGateway")
        val db = root.getJSONObject("database")
        val storage = root.optJSONObject("storageAndBackup") ?: root.optJSONObject("storage") ?: JSONObject()
        val net = root.optJSONObject("websocket") ?: root.optJSONObject("network") ?: JSONObject()
        ServerHealthSummary(
            apiStatus = api.optString("status", "online"),
            dbEngine = db.optString("engine", "ESN-X DB"),
            storageStatus = storage.optString("backupReadiness", storage.optString("status", "ready")),
            activeWsUsers = net.optInt("activeConnections", net.optInt("onlineUsers", 0)),
            uptimeSeconds = api.optInt("uptimeSeconds", 0)
        )
    } catch (_: Exception) {
        null
    }
}

private suspend fun callFaydaDemoVerify(
    referenceNumber: String,
    bearerToken: String? = null
): String = withContext(Dispatchers.IO) {
    var conn: HttpURLConnection? = null
    try {
        val url = URL("${BuildConfig.ESNX_API_BASE}/v1/identity/fayda/demo-verify")
        conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 4000
            readTimeout = 4000
            requestMethod = "POST"
            setRequestProperty("Content-Type", "application/json")
            if (!bearerToken.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer $bearerToken")
            }
            doOutput = true
        }
        OutputStreamWriter(conn.outputStream).use {
            it.write(JSONObject().put("referenceNumber", referenceNumber).toString())
        }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
        if (code in 200..299 && text.isNotBlank()) {
            val json = JSONObject(text)
            "${json.optString("statusBadge", "TEST VERIFIED")} · Ref: ${json.optString("identityReferenceId")}"
        } else {
            "Auth or Adapter Note ($code): Sign in to execute demo verify."
        }
    } catch (_: Exception) {
        "Offline: Connect to ESN-X server to test Fayda Demo Adapter."
    } finally {
        conn?.disconnect()
    }
}

private suspend fun syncOfflineOutbox(
    db: EsnxOfflineDbHelper,
    bearerToken: String? = null
) = withContext(Dispatchers.IO) {
    val pending = db.listOutboxMessages().filter { it.syncStatus == "pending" || it.syncStatus == "sent" }
    if (pending.isEmpty()) return@withContext
    var conn: HttpURLConnection? = null
    try {
        val url = URL("${BuildConfig.ESNX_API_BASE}/v1/communication/messages/sync")
        conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 4000
            readTimeout = 4000
            requestMethod = "POST"
            setRequestProperty("Content-Type", "application/json")
            if (!bearerToken.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer $bearerToken")
            }
            doOutput = true
        }
        val arr = JSONArray()
        pending.forEach {
            arr.put(
                JSONObject()
                    .put("localId", it.localId)
                    .put("recipientId", it.recipientId)
                    .put("body", it.body)
            )
        }
        OutputStreamWriter(conn.outputStream).use {
            it.write(JSONObject().put("messages", arr).toString())
        }
        if (conn.responseCode in 200..299) {
            pending.forEach { db.updateOutboxStatus(it.localId, "delivered") }
        }
    } catch (_: Exception) {
        // Keep queued safely in SQLite as 'pending' until server is reachable
    } finally {
        conn?.disconnect()
    }
}

private fun parseServicesJson(raw: String): List<ServiceDirectoryItem> {
    val root = JSONObject(raw)
    val arr = root.getJSONArray("services")
    val list = mutableListOf<ServiceDirectoryItem>()
    for (i in 0 until arr.length()) {
        val obj = arr.getJSONObject(i)
        list.add(
            ServiceDirectoryItem(
                id = obj.getString("id"),
                code = obj.getString("serviceCode"),
                title = obj.getString("title"),
                sector = obj.getString("sector"),
                sourceLabel = obj.optString("sourceLabel", "DEMO DATA")
            )
        )
    }
    return list
}
