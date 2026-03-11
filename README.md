# envcheck-cli

[![npm version](https://img.shields.io/npm/v/envcheck-cli.svg)](https://www.npmjs.com/package/envcheck-cli)
[![downloads](https://img.shields.io/npm/dm/envcheck-cli.svg)](https://www.npmjs.com/package/envcheck-cli)

Environment file validator for Node.js projects. Stop pushing broken .env configs.

## Features

- ✅ Compare `.env` vs `.env.example` 
- ✅ Find missing, extra, and empty vars
- ✅ Scan code for undefined `process.env.*` usage
- ✅ CI-friendly exit codes
- ✅ Zero dependencies

## Install

```bash
npm install -g envcheck-cli
```

Or run directly:

```bash
npx envcheck-cli
```

## Usage

```bash
# Check current directory
envcheck

# Check multiple projects
envcheck ./api ./web

# Scan code for undefined env vars
envcheck --scan

# Strict mode (warnings = errors)
envcheck --strict

# Quiet mode (errors only)
envcheck --quiet
```

## What it checks

| Check | Type | Description |
|-------|------|-------------|
| ❌ Missing | Error | In `.env.example` but not in `.env` |
| ⚠️ Extra | Warning | In `.env` but not in template |
| ⚠️ Empty | Warning | Has example value but actual is empty |
| ❌ Undefined | Error | Used in code but not defined |

## CI Integration

```yaml
# GitHub Actions
- run: npx envcheck-cli --strict
```

```bash
# Exit code 1 on issues
envcheck --strict && echo "All good!" || echo "Fix your env!"
```

## Options

| Flag | Description |
|------|-------------|
| `--scan`, `-s` | Scan JS/TS files for `process.env` usage |
| `--quiet`, `-q` | Only show errors |
| `--strict` | Treat warnings as errors |
| `--help`, `-h` | Show help |

## Example Output

```
📁 Project: /Users/dev/my-api

❌ 3 missing from .env
⚠️  1 extra vars (not in template)
⚠️  2 empty (has example value)

Missing:
  - DATABASE_URL
  - REDIS_URL
  - API_SECRET

✗ Issues found
```

## Why?

Because "works on my machine" shouldn't be your deployment strategy.

## License

MIT

## Author

Built by [Next Frontier](https://github.com/NextFrontierBuilds) 🧭
