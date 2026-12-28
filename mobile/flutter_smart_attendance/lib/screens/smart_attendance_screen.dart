import 'package:flutter/material.dart';
import '../services/ble_proximity_service.dart';

class SmartAttendanceScreen extends StatefulWidget {
  const SmartAttendanceScreen({
    super.key,
    required this.baseUrl,
    required this.authToken,
    required this.sessionId,
    required this.classLabel,
  });

  final String baseUrl;
  final String authToken;
  final String sessionId;
  final String classLabel;

  @override
  State<SmartAttendanceScreen> createState() => _SmartAttendanceScreenState();
}

class _SmartAttendanceScreenState extends State<SmartAttendanceScreen> {
  late final BleProximityService _bleService;
  final BleSchoolCalibrationModel _calibration = const BleSchoolCalibrationModel();

  bool _sessionActive = false;
  bool _muted = false;
  double _volume = 0.8;
  int _presentCount = 0;
  int _unverifiedCount = 0;
  String _lastAlertBanner = 'Privacy Standby: BLE scanning is OFF until teacher switches ON.';

  @override
  void initState() {
    super.initState();
    _bleService = BleProximityService(baseUrl: widget.baseUrl, authToken: widget.authToken);
  }

  @override
  void dispose() {
    _bleService.dispose();
    super.dispose();
  }

  Future<void> _toggleSession(bool turnOn) async {
    if (turnOn) {
      await _bleService.startActiveSessionScan(
        sessionId: widget.sessionId,
        calibration: _calibration,
        onServerResponse: (payload) {
          final session = payload['session'] as Map<String, dynamic>?;
          if (session != null && mounted) {
            setState(() {
              _presentCount = (session['presentCount'] as num?)?.toInt() ?? _presentCount;
              _unverifiedCount = (session['unverifiedCount'] as num?)?.toInt() ?? _unverifiedCount;
            });
          }
        },
        onAnonymousAudioAlert: (cueMsg) {
          if (!mounted) return;
          setState(() => _lastAlertBanner = _muted ? '[Muted] $cueMsg' : cueMsg);
        },
      );
      setState(() => _sessionActive = true);
    } else {
      await _bleService.stopScan(sessionId: widget.sessionId);
      setState(() => _sessionActive = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Smart 20m BLE Attendance · ${widget.classLabel}'),
        backgroundColor: const Color(0xFF0B1F3A),
        foregroundColor: Colors.white,
      ),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Card(
              child: SwitchListTile(
                title: Text(_sessionActive ? 'Attendance ON (20m BLE Active)' : 'Attendance OFF (Privacy Standby)'),
                subtitle: Text('Max Zone: ${_calibration.nominalRadiusMeters.toStringAsFixed(0)}m · Present RSSI >= ${_calibration.rssiThresholdPresentDbm} dBm'),
                value: _sessionActive,
                onChanged: (val) => _toggleSession(val),
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        children: [
                          const Text('Present', style: TextStyle(fontSize: 12)),
                          Text('$_presentCount', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
                        ],
                      ),
                    ),
                  ),
                ),
                Expanded(
                  child: Card(
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Column(
                        children: [
                          const Text('Manual Review', style: TextStyle(fontSize: 12)),
                          Text('$_unverifiedCount', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text('Privacy-Safe Audio Cue Monitor', style: TextStyle(fontWeight: FontWeight.w600)),
                        IconButton(
                          icon: Icon(_muted ? Icons.volume_off : Icons.volume_up),
                          onPressed: () => setState(() => _muted = !_muted),
                        ),
                      ],
                    ),
                    Slider(
                      value: _volume,
                      min: 0.0,
                      max: 1.0,
                      onChanged: _muted ? null : (v) => setState(() => _volume = v),
                    ),
                    Text(_lastAlertBanner, style: const TextStyle(fontSize: 12)),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
