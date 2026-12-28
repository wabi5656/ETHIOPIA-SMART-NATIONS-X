import 'package:flutter/material.dart';
import 'screens/universal_registration_screen.dart';
import 'screens/smart_mark_entry_screen.dart';
import 'screens/global_governance_screen.dart';

void main() {
  runApp(const UemsInfinityApp());
}

class UemsInfinityApp extends StatefulWidget {
  const UemsInfinityApp({super.key});

  @override
  State<UemsInfinityApp> createState() => _UemsInfinityAppState();
}

class _UemsInfinityAppState extends State<UemsInfinityApp> {
  int _tabIndex = 0;
  final String _apiBaseUrl = const String.fromEnvironment(
    'UEMS_API_BASE_URL',
    defaultValue: 'http://localhost:3000/api',
  );
  final String _bearerToken = const String.fromEnvironment('UEMS_JWT_TOKEN', defaultValue: '');

  @override
  Widget build(BuildContext context) {
    final pages = <Widget>[
      UniversalRegistrationScreen(apiBaseUrl: _apiBaseUrl, bearerToken: _bearerToken),
      SmartMarkEntryScreen(apiBaseUrl: _apiBaseUrl, bearerToken: _bearerToken),
      GlobalGovernanceScreen(apiBaseUrl: _apiBaseUrl, bearerToken: _bearerToken),
    ];

    return MaterialApp(
      title: 'ETHIOPIA SMART NATIONS X · UEMS ∞',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        colorSchemeSeed: const Color(0xFF0F294A),
      ),
      home: Scaffold(
        appBar: AppBar(
          title: const Text('UEMS ∞ · ITOOPHIYAA TOKKO'),
        ),
        body: pages[_tabIndex],
        bottomNavigationBar: NavigationBar(
          selectedIndex: _tabIndex,
          onDestinationSelected: (i) => setState(() => _tabIndex = i),
          destinations: const [
            NavigationDestination(icon: Icon(Icons.badge_outlined), label: 'Identity & Institutions'),
            NavigationDestination(icon: Icon(Icons.grid_view_outlined), label: 'Smart Marks'),
            NavigationDestination(icon: Icon(Icons.admin_panel_settings_outlined), label: 'Governance'),
          ],
        ),
      ),
    );
  }
}
