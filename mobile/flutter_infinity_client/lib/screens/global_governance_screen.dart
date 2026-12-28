import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

class GlobalGovernanceScreen extends StatefulWidget {
  final String apiBaseUrl;
  final String bearerToken;

  const GlobalGovernanceScreen({
    super.key,
    required this.apiBaseUrl,
    required this.bearerToken,
  });

  @override
  State<GlobalGovernanceScreen> createState() => _GlobalGovernanceScreenState();
}

class _GlobalGovernanceScreenState extends State<GlobalGovernanceScreen> {
  bool _loading = false;
  String _statusMessage = 'Load system health & pending universal approvals.';
  Map<String, dynamic>? _health;
  List<dynamic> _approvals = [];

  Future<void> _fetchGovernanceSummary() async {
    if (widget.bearerToken.isEmpty) {
      setState(() => _statusMessage = 'Sign in with a valid Bearer JWT to inspect governance queues.');
      return;
    }
    setState(() => _loading = true);
    try {
      final headers = {'Authorization': 'Bearer ${widget.bearerToken}'};
      final inspRes = await http.get(
        Uri.parse('${widget.apiBaseUrl}/global-gov/inspection/summary'),
        headers: headers,
      );
      final appRes = await http.get(
        Uri.parse('${widget.apiBaseUrl}/global-gov/approvals'),
        headers: headers,
      );
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (inspRes.statusCode == 200) {
          final decoded = jsonDecode(inspRes.body) as Map<String, dynamic>;
          _health = decoded['health'] as Map<String, dynamic>?;
        }
        if (appRes.statusCode == 200) {
          final decoded = jsonDecode(appRes.body) as Map<String, dynamic>;
          _approvals = (decoded['requests'] as List<dynamic>?) ?? [];
        }
        _statusMessage = 'Inspection & governance queue synchronized.';
      });
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _statusMessage = 'Network inspection error: $err';
      });
    }
  }

  Future<void> _decideRequest(String id, String decision) async {
    final res = await http.post(
      Uri.parse('${widget.apiBaseUrl}/global-gov/approvals/$id/decide'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ${widget.bearerToken}',
      },
      body: jsonEncode({
        'decision': decision,
        'comment': 'Reviewed from UEMS ∞ Flutter Governance Mobile Console',
      }),
    );
    if (!mounted) return;
    setState(() {
      _statusMessage = res.statusCode == 200
          ? 'Decision "$decision" recorded and audited.'
          : 'Decision blocked (${res.statusCode}): ${res.body}';
    });
    if (res.statusCode == 200) {
      await _fetchGovernanceSummary();
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Super Governance & Inspection', style: Theme.of(context).textTheme.titleLarge),
            FilledButton.icon(
              onPressed: _loading ? null : _fetchGovernanceSummary,
              icon: const Icon(Icons.sync),
              label: const Text('Sync'),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(_statusMessage, style: Theme.of(context).textTheme.bodyMedium),
        const SizedBox(height: 12),
        if (_health != null)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Health: ${_health!['status']} · Active Modules: ${_health!['activeModulesCount']}/${_health!['totalModulesCount']}'),
                  Text('Records: ${_health!['totalRecords']} · Open Errors: ${_health!['openFrontendErrors']}'),
                ],
              ),
            ),
          ),
        const SizedBox(height: 12),
        Text('Universal Approval Queue (${_approvals.length})', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        for (final req in _approvals)
          Card(
            child: ListTile(
              title: Text('${req['title']}'),
              subtitle: Text('${req['workflowCode']} · Step ${req['currentStepOrder']} · ${req['status']}'),
              trailing: req['status'] == 'pending' || req['status'] == 'in_review'
                  ? PopupMenuButton<String>(
                      onSelected: (val) => _decideRequest('${req['id']}', val),
                      itemBuilder: (_) => const [
                        PopupMenuItem(value: 'approved', child: Text('Approve Step')),
                        PopupMenuItem(value: 'returned_for_correction', child: Text('Return for Correction')),
                        PopupMenuItem(value: 'rejected', child: Text('Reject')),
                      ],
                    )
                  : null,
            ),
          ),
      ],
    );
  }
}
