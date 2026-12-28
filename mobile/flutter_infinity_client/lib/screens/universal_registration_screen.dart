import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

class UniversalRegistrationScreen extends StatefulWidget {
  final String apiBaseUrl;
  final String bearerToken;

  const UniversalRegistrationScreen({
    super.key,
    required this.apiBaseUrl,
    required this.bearerToken,
  });

  @override
  State<UniversalRegistrationScreen> createState() => _UniversalRegistrationScreenState();
}

class _UniversalRegistrationScreenState extends State<UniversalRegistrationScreen> {
  final _lookupCtrl = TextEditingController();
  final _fullNameCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _deptCtrl = TextEditingController(text: 'Natural Sciences');
  String _statusMessage = 'Ready for Employee ID lookup or Universal Registration.';

  @override
  void dispose() {
    _lookupCtrl.dispose();
    _fullNameCtrl.dispose();
    _emailCtrl.dispose();
    _phoneCtrl.dispose();
    _deptCtrl.dispose();
    super.dispose();
  }

  Future<void> _lookupEmployee() async {
    final code = _lookupCtrl.text.trim();
    if (code.isEmpty) return;
    final res = await http.get(
      Uri.parse('${widget.apiBaseUrl}/infinity/employees/lookup/${Uri.encodeComponent(code)}'),
      headers: {
        if (widget.bearerToken.isNotEmpty) 'Authorization': 'Bearer ${widget.bearerToken}',
      },
    );
    if (!mounted) return;
    setState(() {
      if (res.statusCode == 200) {
        final data = jsonDecode(res.body) as Map<String, dynamic>;
        final emp = data['employee'] as Map<String, dynamic>;
        _statusMessage = 'Identified: ${emp['fullName']} · ${emp['institutionName']} (${emp['department']})';
      } else {
        _statusMessage = 'Lookup error (${res.statusCode}): ${res.body}';
      }
    });
  }

  Future<void> _registerEmployee() async {
    final res = await http.post(
      Uri.parse('${widget.apiBaseUrl}/infinity/employees'),
      headers: {
        'Content-Type': 'application/json',
        if (widget.bearerToken.isNotEmpty) 'Authorization': 'Bearer ${widget.bearerToken}',
      },
      body: jsonEncode({
        'fullName': _fullNameCtrl.text.trim(),
        'email': _emailCtrl.text.trim(),
        'phoneNumber': _phoneCtrl.text.trim(),
        'department': _deptCtrl.text.trim(),
      }),
    );
    if (!mounted) return;
    setState(() {
      _statusMessage = res.statusCode == 201
          ? 'Universal Employee registered and synced cleanly.'
          : 'Registration rejected (${res.statusCode}): ${res.body}';
    });
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text('Universal Employee & Identity Engine', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _lookupCtrl,
                decoration: const InputDecoration(
                  labelText: 'Employee ID / Code Lookup',
                  border: OutlineInputBorder(),
                ),
              ),
            ),
            const SizedBox(width: 8),
            FilledButton(onPressed: _lookupEmployee, child: const Text('Identify')),
          ],
        ),
        const SizedBox(height: 16),
        TextField(controller: _fullNameCtrl, decoration: const InputDecoration(labelText: 'Full Name')),
        const SizedBox(height: 8),
        TextField(controller: _emailCtrl, decoration: const InputDecoration(labelText: 'Email Address')),
        const SizedBox(height: 8),
        TextField(controller: _phoneCtrl, decoration: const InputDecoration(labelText: 'Phone Number')),
        const SizedBox(height: 8),
        TextField(controller: _deptCtrl, decoration: const InputDecoration(labelText: 'Department')),
        const SizedBox(height: 12),
        FilledButton(onPressed: _registerEmployee, child: const Text('Register Universal Employee')),
        const SizedBox(height: 16),
        Text(_statusMessage, style: Theme.of(context).textTheme.bodyMedium),
      ],
    );
  }
}
