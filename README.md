# SD Chat

A secure, real-time messaging application built with React Native and Expo, featuring end-to-end encryption, push notifications, and seamless cross-platform support.

## Overview

SD Chat is a modern messaging application that prioritizes security and user experience. The app enables users to send encrypted messages, share images and files, and communicate in real-time with a clean, intuitive interface. Built with privacy in mind, all messages are protected with end-to-end encryption, ensuring that only the intended recipients can read the content.

## Features

### 🔐 Security & Encryption
- **End-to-End Encryption**: All messages are encrypted using ChaCha20-Poly1305 encryption algorithm
- **Key Management**: Automatic key pair generation during registration using X25519 (`nacl.box`) cryptography
- **Secure Key Storage**: Private keys stored securely on device using Expo Secure Store
- **Conversation Keys**: Unique encryption keys for each conversation, wrapped with participants' public keys
- **Key Backup Vault**: Optional passphrase-protected backup of the identity key to a self-hosted vault, for recovery when no paired device is left

### 💬 Messaging
- **Real-time Messaging**: Instant message delivery using Supabase real-time subscriptions
- **Multiple Message Types**: Support for text messages, images, and file attachments
- **Message History**: Persistent message storage with automatic loading
- **Image Zoom**: Full-screen image viewing with zoom functionality
- **File Sharing**: Upload and download files directly within conversations

### 👥 User Management
- **User Profiles**: Customizable display names and avatars
- **User Search**: Real-time search to find and start conversations with other users
- **Conversation List**: View all conversations with last message previews and timestamps
- **Online Status**: Visual indicators for user availability

### 🔔 Notifications
- **Push Notifications**: Receive notifications for new messages even when app is closed
- **Notification Handling**: Tap notifications to navigate directly to conversations
- **Background Updates**: Automatic conversation list refresh on notification receipt

### 🎨 User Interface
- **Modern Design**: Clean, intuitive interface built with Gluestack UI components
- **Responsive Layout**: Optimized for both iOS and Android devices
- **Keyboard Handling**: Smart keyboard avoidance for seamless typing experience
- **Dark Mode**: Default (follows the phone), Light or Dark

## Technologies Used

### Frontend Framework
- **React Native**: Cross-platform mobile application framework
- **Expo**: Development platform and toolchain for React Native
- **Expo Router**: File-based routing system for navigation
- **TypeScript**: Type-safe JavaScript for better code quality

### UI & Styling
- **Gluestack UI**: Modern, accessible component library
- **NativeWind**: Tailwind CSS for React Native
- **React Native Reanimated**: Smooth animations and gestures
- **Lucide React Native**: Beautiful icon library

### Backend & Database
- **Supabase**: Backend-as-a-Service platform providing:
  - PostgreSQL database for data storage
  - Real-time subscriptions for live updates
  - Authentication service for user management
  - Storage buckets for file and image uploads
  - Edge Functions for serverless operations

### Encryption & Security
- **@stablelib/chacha20poly1305**: ChaCha20-Poly1305 encryption implementation
- **tweetnacl**: Ed25519 key pair generation and ECDH key exchange
- **expo-crypto**: Cryptographic functions and random number generation
- **expo-secure-store**: Secure key storage on device

### Media & Files
- **expo-image-picker**: Image selection from gallery or camera
- **expo-document-picker**: File selection and upload
- **expo-image-manipulator**: Image resizing and compression

### Notifications
- **expo-notifications**: Push notification handling
- **expo-device**: Device information for notification setup

### State Management
- **React Context API**: User authentication and profile state management
- **AsyncStorage**: Local data persistence

## Supabase Integration

SD Chat leverages Supabase as its complete backend solution, providing:

### Database
- **PostgreSQL Database**: Stores user profiles, conversations, messages, and conversation participants
- **Real-time Subscriptions**: Live updates for new messages and conversation changes
- **Row Level Security**: Database-level security policies
- **Database Functions**: Custom PostgreSQL functions for conversation creation and message management

### Authentication
- **Email/Password Auth**: Secure user authentication with Supabase Auth
- **Password Reset**: A code sent by email, typed in the app
- **Session Management**: Automatic token refresh and session persistence
- **User Profiles**: Extended user data stored in profiles table

### Storage
- **Storage Buckets**: Three dedicated buckets for different content types:
  - `avatars`: User profile pictures
  - `storage-msg`: Message images
  - `chat-files`: File attachments
- **Signed URLs**: Time-limited access URLs for secure file sharing
- **Automatic Cleanup**: Old files removed when replaced

### Edge Functions
- **Push Notification Service**: Serverless function triggered by database webhooks
- **Message Processing**: Automatic push notification dispatch when new messages are created
- **Deno Runtime**: Fast, secure serverless execution environment

### Real-time Features
- **Postgres Changes**: Real-time database change notifications
- **Channel Subscriptions**: Subscribe to specific conversation channels
- **Automatic Reconnection**: Handles network interruptions gracefully

## Project Structure

```
sd-chat/
├── .github/         # CI workflows and the script that runs the Maestro tests
├── app/             # Screens and routes (expo-router): login, chats, settings, key management
├── assets/          # Fonts, icons and images
├── components/      # Reusable UI components, including the Gluestack ones, and their tests
├── confirm-page/    # Static web page that confirms a new account from the email link
├── constants/       # Colors, emojis, input styles and test IDs
├── documentation/   # Docs by feature: screens, Supabase, testing, accessibility
├── maestro/         # End-to-end test flows and their mail scripts
├── perf/            # Performance checks (Flashlight and render tests)
├── sd-chat-vault/   # Self-hosted key backup service (runs on a Raspberry Pi)
├── supabase/        # Config, database migrations and tests, Edge Functions, email templates
├── types/           # Global type declarations
└── utility/         # App logic: encryption, sessions, sign-in, messages, push, offline storage
```

## Security Architecture

### Encryption Flow
1. **Registration**: User generates an X25519 key pair (public/private)
2. **Key Exchange**: Public keys stored in database, private keys in device secure storage
3. **Conversation Setup**: Unique conversation key generated and wrapped with each participant's public key
4. **Message Encryption**: Each message encrypted with unique key, wrapped with conversation key
5. **Message Decryption**: Recipient unwraps keys using their private key to decrypt messages

### Key Features
- **Forward Secrecy**: Each message uses a unique encryption key
- **Key Wrapping**: Conversation keys securely exchanged using ECDH
- **Secure Storage**: Private keys never leave the device
- **Key Caching**: Conversation keys cached for performance while maintaining security

### Key Recovery

Two independent paths restore an account's identity key on a new device:

1. **Device pairing** — a same-room 4-digit code gate, then a QR handover from a
   device that still holds the key. Restores conversation keys too, but needs a
   second working device.
2. **Key backup vault** *(new)* — the key is sealed on-device with a scrypt-derived
   key from a recovery passphrase, and only the ciphertext is uploaded to a
   self-hosted vault (a Raspberry Pi behind a Cloudflare Tunnel). Needs no second
   device, but the user must remember the passphrase.

The vault is zero-knowledge: it stores an opaque blob, verifies the caller's
Supabase JWT locally, and never sees the passphrase or any plaintext key. The
recovery passphrase is separate from the login password and is stored nowhere —
if it is forgotten, the backup cannot be opened by anyone, by design. Supabase
holds only the non-secret KDF parameters and nonce; the ciphertext never touches
it. Conversation keys are not in the blob — after recovery they are re-derived
from each participant row.

Setup and operation: `sd-chat-vault/DEPLOY.md`.

## Documentation

Comprehensive documentation is available in the `documentation/` folder, covering:
- Individual screen documentation
- Utility functions and APIs
- Supabase configuration and Edge Functions
- Security and encryption details

## License

This project is private and proprietary.
