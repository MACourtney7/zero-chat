# Zero Chat

A serverless, zero-footprint end-to-end encrypted peer-to-peer WebRTC chat client and embeddable `ZeroChatWidget` powered by Rust and WebAssembly.

## Privacy Model

- **Zero persistent storage**: No `localStorage`, `sessionStorage`, cookies, or `indexedDB` state.
- **Ephemeral memory**: Keys and decrypted messages live only in volatile Wasm heap memory and are zeroed on unload or burn.
- **Blind signaling**: Peer discovery and SDP exchange use `zero_network` as an untrusted dead-drop relay; direct WebRTC DataChannels carry ChaCha20-Poly1305 AEAD frames signed with Ed25519.

## Prerequisites

- [Rust](https://rustup.rs/) with the `wasm32-unknown-unknown` target (`rustup target add wasm32-unknown-unknown`)
- [Node.js](https://nodejs.org/)
- [Python 3](https://www.python.org/)

## Development & Testing

```bash
# Run Rust workspace tests
cargo test

# Build the zero_client Wasm target
cargo build -p zero_client --target wasm32-unknown-unknown
```

See [docs/deployment.md](docs/deployment.md) for Cloudflare Pages deployment and workflow secrets.

## License

Dual-licensed under [Apache-2.0](LICENSE-APACHE) or [MIT](LICENSE-MIT), at your option.
