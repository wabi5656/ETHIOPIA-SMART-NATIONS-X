import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

class SmartMarkEntryScreen extends StatefulWidget {
  final String apiBaseUrl;
  final String bearerToken;

  const SmartMarkEntryScreen({
    super.key,
    required this.apiBaseUrl,
    required this.bearerToken,
  });

  @override
  State<SmartMarkEntryScreen> createState() => _SmartMarkEntryScreenState();
}

class _SmartMarkEntryScreenState extends State<SmartMarkEntryScreen> {
  final _assmtCtrl = TextEditingController(text: '18');
  final _quizCtrl = TextEditingController(text: '9');
  final _medCtrl = TextEditingController(text: '26');
  final _finalCtrl = TextEditingController(text: '34');
  String _validationNote = 'Green: Complete & Valid';

  @override
  void dispose() {
    _assmtCtrl.dispose();
    _quizCtrl.dispose();
    _medCtrl.dispose();
    _finalCtrl.dispose();
    super.dispose();
  }

  double? _parse(String v) => v.trim().isEmpty ? null : double.tryParse(v.trim());

  void _recalculate() {
    final a = _parse(_assmtCtrl.text);
    final q = _parse(_quizCtrl.text);
    final m = _parse(_medCtrl.text);
    final f = _parse(_finalCtrl.text);
    if ((a != null && (a < 0 || a > 20)) ||
        (q != null && (q < 0 || q > 10)) ||
        (m != null && (m < 0 || m > 30)) ||
        (f != null && (f < 0 || f > 40))) {
      setState(() => _validationNote = 'Red: Invalid score exceeds max or negative.');
      return;
    }
    if (a == null || q == null || m == null || f == null) {
      setState(() => _validationNote = 'Yellow: Incomplete score components.');
      return;
    }
    final total = a + q + m + f;
    setState(() => _validationNote = 'Green: Total ${total.toStringAsFixed(1)} / 100 (${total >= 50 ? 'Pass' : 'Fail'})');
  }

  Future<void> _saveSampleBox() async {
    _recalculate();
    final res = await http.post(
      Uri.parse('${widget.apiBaseUrl}/infinity/smart-marks/save-batch'),
      headers: {
        'Content-Type': 'application/json',
        if (widget.bearerToken.isNotEmpty) 'Authorization': 'Bearer ${widget.bearerToken}',
      },
      body: jsonEncode({
        'subjectId': 'sub-001',
        'gradeLevel': 'Grade 11',
        'section': 'A',
        'rows': [
          {
            'studentId': 'stu-001',
            'assessmentScore': _parse(_assmtCtrl.text),
            'quizScore': _parse(_quizCtrl.text),
            'medScore': _parse(_medCtrl.text),
            'finalScore': _parse(_finalCtrl.text),
          }
        ],
      }),
    );
    if (!mounted) return;
    setState(() {
      _validationNote = res.statusCode == 200
          ? 'Saved to student academic record.'
          : 'Server check (${res.statusCode}): ${res.body}';
    });
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text('Smart Mark Entry Box (20 + 10 + 30 + 40)', style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(child: TextField(controller: _assmtCtrl, onChanged: (_) => _recalculate(), decoration: const InputDecoration(labelText: 'Assessment /20'))),
            const SizedBox(width: 8),
            Expanded(child: TextField(controller: _quizCtrl, onChanged: (_) => _recalculate(), decoration: const InputDecoration(labelText: 'Quiz /10'))),
          ],
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(child: TextField(controller: _medCtrl, onChanged: (_) => _recalculate(), decoration: const InputDecoration(labelText: 'MED /30'))),
            const SizedBox(width: 8),
            Expanded(child: TextField(controller: _finalCtrl, onChanged: (_) => _recalculate(), decoration: const InputDecoration(labelText: 'Final /40'))),
          ],
        ),
        const SizedBox(height: 12),
        Text(_validationNote, style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 12),
        FilledButton(onPressed: _saveSampleBox, child: const Text('Save Score Box')),
      ],
    );
  }
}
