# tech/mobile-app

Mobile application development pack.

## Stack
- **Primary:** React Native + Expo (SDK 50+)
- **Alternative:** Flutter (Dart)
- **State management:** Zustand, Jotai, or Redux Toolkit
- **Backend:** Supabase, Firebase, or custom API
- **Navigation:** Expo Router or React Navigation

## Team
| Role | Responsibility |
|------|---------------|
| Lead Mobile Engineer | Build and ship the app; owns screens, navigation, native APIs |
| UX Advisor | Mobile UX patterns, platform conventions (iOS HIG, Material Design) |
| Backend Architect | API design, auth, push notifications, backend services |
| Code Reviewer | Platform compliance, permissions review, security, test coverage |

## When to use this pack
- Building a new mobile app targeting iOS and Android
- Adding features to an existing React Native or Flutter app
- Integrating native device APIs (camera, location, notifications)

## Safety rules
- Never request permissions not justified by core functionality
- Always test on a real iOS device and Android device before release
- Never store sensitive data (tokens, PII) in AsyncStorage unencrypted
- App store submissions require Approver sign-off

## Key outputs
- Functional cross-platform app with Expo or Flutter build artifacts
- `docs/plan.md` — screen map, navigation structure, API contract
- `docs/handoff.md` — build instructions, environment setup, release checklist
