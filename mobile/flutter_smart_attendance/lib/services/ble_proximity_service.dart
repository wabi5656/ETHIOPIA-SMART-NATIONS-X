import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'package:flutter_blue_plus/flutter_blue_plus.dart';
import 'package:http/http.dart' as http;
import 'package:web_socket_channel/web_socket_channel.dart';

/// Smart 20-Meter Classroom BLE Attendance Engine for Android.
///
/// Privacy guarantees:
/// 1. Scanning remains strictly OFF until teacher manually switches session ON (`status == 'active'`).
/// 2. No background GPS or continuous location trail is stored.
/// 3. Audio alert playback uses anonymous cue codes (`CUE-xxx`) so student identities are never spoken over speakers.
class BleSchoolCalibrationModel {
  final double nominalRadiusMeters;
  final int txPowerDbm;
  final int rssiThresholdPresentDbm;
  final int rssiThresholdUncertainDbm;
  final double pathLossExponent;

  const BleSchoolCalibrationModel({
    this.nominalRadiusMeters = 20.0,
    this.txPowerDbm = -59,
    this.rssiThresholdPresentDbm = -76,
    this.rssiThresholdUncertainDbm = -88,
    this.pathLossExponent = 2.4,
  });

  factory BleSchoolCalibrationModel.fromJson(Map<String, dynamic> json) {
    return BleSchoolCalibrationModel(
      nominalRadiusMeters: (json['nominalRadiusMeters'] as num?)?.toDouble() ?? 20.0,
      txPowerDbm: (json['txPowerDbm'] as num?)?.toInt() ?? -59,
      rssiThresholdPresentDbm: (json['rssiThresholdPresentDbm'] as num?)?.toInt() ?? -76,
      rssiThresholdUncertainDbm: (json['rssiThresholdUncertainDbm'] as num?)?.toInt() ?? -88,
      pathLossExponent: (json['pathLossExponent'] as num?)?.toDouble() ?? 2.4,
    );
  }

  double estimateDistanceMeters(int rssiDbm) {
    final exponent = (txPowerDbm - rssiDbm) / (10.0 * pathLossExponent);
    return math.pow(10.0, exponent).toDouble();
  }
}

class BleProximityService {
  BleProximityService({required this.baseUrl, required this.authToken});

  final String baseUrl;
  final String authToken;

  static final Guid uemsServiceUuid = Guid('0000fe89-0000-1000-8000-00805f9b34fb');

  StreamSubscription<List<ScanResult>>? _scanSub;
  WebSocketChannel? _wsChannel;
  bool _scanningActive = false;

  bool get isScanningActive => _scanningActive;

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $authToken',
      };

  Future<void> controlSession(String sessionId, String action) async {
    final uri = Uri.parse('$baseUrl/api/smart-attendance/sessions/$sessionId/control');
    final resp = await http.post(uri, headers: _headers, body: jsonEncode({'action': action}));
    if (resp.statusCode >= 400) {
      throw Exception('Failed session control ($action): ${resp.body}');
    }
  }

  /// Starts BLE scanning ONLY after teacher explicitly activates an attendance session.
  Future<void> startActiveSessionScan({
    required String sessionId,
    required BleSchoolCalibrationModel calibration,
    required void Function(Map<String, dynamic> event) onServerResponse,
    required void Function(String alertCueMessage) onAnonymousAudioAlert,
  }) async {
    if (_scanningActive) return;
    _scanningActive = true;

    await controlSession(sessionId, 'start');

    final seenTokens = <String>{};
    await FlutterBluePlus.startScan(
      withServices: [uemsServiceUuid],
      timeout: const Duration(minutes: 15),
    );

    _scanSub = FlutterBluePlus.scanResults.listen((results) async {
      if (!_scanningActive) return;
      for (final result in results) {
        final rawPayload = result.advertisementData.serviceData[uemsServiceUuid];
        if (rawPayload == null || rawPayload.isEmpty) continue;
        final tokenPublicId = utf8.decode(rawPayload, allowMalformed: true).trim().toUpperCase();
        if (tokenPublicId.isEmpty || seenTokens.contains(tokenPublicId)) continue;

        final rssi = result.rssi;
        if (rssi < calibration.rssiThresholdUncertainDbm) {
          // Out of nominal 20-meter classroom zone: drop silently with no trace stored.
          continue;
        }
        seenTokens.add(tokenPublicId);

        final uri = Uri.parse('$baseUrl/api/smart-attendance/sessions/$sessionId/ble-detect');
        try {
          final res = await http.post(
            uri,
            headers: _headers,
            body: jsonEncode({
              'tokenPublicId': tokenPublicId,
              'rssiDbm': rssi,
            }),
          );
          if (res.statusCode < 200 || res.statusCode >= 300) {
            seenTokens.remove(tokenPublicId);
            continue;
          }
          final decoded = jsonDecode(res.body) as Map<String, dynamic>;
          onServerResponse(decoded);

          final audioAlert = decoded['audioAlert'] as Map<String, dynamic>?;
          if (audioAlert != null) {
            final cue = (audioAlert['anonymousCueCode'] ?? 'CUE-ALERT').toString();
            onAnonymousAudioAlert('$cue: Teacher attention requested');
          }
        } catch (_) {
          // Allow retry on next advertisement packet if network is momentarily unavailable.
          seenTokens.remove(tokenPublicId);
        }
      }
    });
  }

  Future<void> stopScan({String? sessionId, bool pauseOnly = false}) async {
    _scanningActive = false;
    await _scanSub?.cancel();
    _scanSub = null;
    await FlutterBluePlus.stopScan();
    if (sessionId != null) {
      await controlSession(sessionId, pauseOnly ? 'pause' : 'stop');
    }
  }

  Stream<Map<String, dynamic>> connectRealtimeSocket() {
    final wsUri = Uri.parse(baseUrl.replaceFirst('http', 'ws') + '/ws?token=$authToken');
    _wsChannel = WebSocketChannel.connect(wsUri);
    return _wsChannel!.stream.map((raw) => jsonDecode(raw.toString()) as Map<String, dynamic>);
  }

  Future<void> dispose() async {
    await stopScan();
    await _wsChannel?.sink.close();
  }
}
