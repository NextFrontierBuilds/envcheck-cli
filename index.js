#!/usr/bin/env node

/**
 * envcheck - Environment file validator
 * Compares .env.example vs .env and scans code for undefined env vars
 * 
 * Built: 2026-03-02 by Meridian (nightly build)
 */

const fs = require('fs');
const path = require('path');

// Colors
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const BLUE = '\x1b[34m';
const CYAN = '\x1b[36m';
const DIM = '\x1b[2m';
const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

// Help text
const HELP = `
${BOLD}envcheck${RESET} — Environment file validator

${BOLD}USAGE${RESET}
  envcheck [options] [directories...]

${BOLD}OPTIONS${RESET}
  --help, -h      Show this help
  --scan, -s      Also scan JS/TS files for process.env usage
  --quiet, -q     Only show errors, not success messages
  --strict        Treat warnings as errors (extra vars, empty values)

${BOLD}EXAMPLES${RESET}
  envcheck                    # Check current directory
  envcheck ./api ./web        # Check multiple projects
  envcheck --scan             # Also scan code for undefined vars
  envcheck --strict           # Fail on warnings too

${BOLD}CHECKS${RESET}
  ${RED}❌ Missing${RESET}     Vars in .env.example but not in .env
  ${YELLOW}⚠️  Extra${RESET}       Vars in .env but not in .env.example
  ${YELLOW}⚠️  Empty${RESET}       Vars with empty value but non-empty example
  ${RED}❌ Undefined${RESET}   process.env.VAR in code but not in .env
`;

// Parse args
const args = process.argv.slice(2);
let showHelp = false;
let scanCode = false;
let quiet = false;
let strict = false;
const dirs = [];

for (const arg of args) {
  if (arg === '--help' || arg === '-h') showHelp = true;
  else if (arg === '--scan' || arg === '-s') scanCode = true;
  else if (arg === '--quiet' || arg === '-q') quiet = true;
  else if (arg === '--strict') strict = true;
  else if (!arg.startsWith('-')) dirs.push(arg);
}

if (showHelp) {
  console.log(HELP);
  process.exit(0);
}

// Default to current directory
if (dirs.length === 0) dirs.push('.');

/**
 * Parse an env file into a Map of key -> value
 */
function parseEnvFile(filePath) {
  const vars = new Map();
  if (!fs.existsSync(filePath)) return null;
  
  const content = fs.readFileSync(filePath, 'utf8');
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    // Skip comments and empty lines
    if (!trimmed || trimmed.startsWith('#')) continue;
    
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex > 0) {
      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();
      // Remove quotes if present
      if ((value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      vars.set(key, value);
    }
  }
  return vars;
}

/**
 * Recursively find JS/TS files
 */
function findSourceFiles(dir, files = []) {
  const skipDirs = ['node_modules', '.git', 'dist', 'build', '.next', 'coverage', 'venv', '.venv', 'env', '__pycache__', '.tox', '.mypy_cache'];
  
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!skipDirs.includes(entry.name)) {
          findSourceFiles(fullPath, files);
        }
      } else if (entry.isFile()) {
        if (/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(entry.name)) {
          files.push(fullPath);
        }
      }
    }
  } catch (e) {
    // Permission denied or other issue, skip
  }
  return files;
}

/**
 * Scan files for process.env.VAR_NAME usage
 */
function scanForEnvVars(dir) {
  const usages = new Map(); // var -> [{file, line}]
  const files = findSourceFiles(dir);
  
  // Patterns to match:
  // process.env.VAR_NAME
  // process.env['VAR_NAME']
  // process.env["VAR_NAME"]
  const patterns = [
    /process\.env\.([A-Z_][A-Z0-9_]*)/g,
    /process\.env\[['"]([A-Z_][A-Z0-9_]*)['"]\]/g
  ];
  
  for (const file of files) {
    try {
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split('\n');
      
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        for (const pattern of patterns) {
          pattern.lastIndex = 0;
          let match;
          while ((match = pattern.exec(line)) !== null) {
            const varName = match[1];
            if (!usages.has(varName)) {
              usages.set(varName, []);
            }
            usages.get(varName).push({
              file: path.relative(dir, file),
              line: i + 1
            });
          }
        }
      }
    } catch (e) {
      // Skip unreadable files
    }
  }
  
  return usages;
}

/**
 * Check a single project directory
 */
function checkProject(dir) {
  const absDir = path.resolve(dir);
  const envPath = path.join(absDir, '.env');
  const examplePath = path.join(absDir, '.env.example');
  
  // Also check common alternatives
  const altExamples = ['.env.sample', '.env.template', 'env.example'];
  let actualExamplePath = examplePath;
  if (!fs.existsSync(examplePath)) {
    for (const alt of altExamples) {
      const altPath = path.join(absDir, alt);
      if (fs.existsSync(altPath)) {
        actualExamplePath = altPath;
        break;
      }
    }
  }
  
  const result = {
    dir: absDir,
    hasEnv: fs.existsSync(envPath),
    hasExample: fs.existsSync(actualExamplePath),
    missing: [],
    extra: [],
    empty: [],
    undefined: [],
    totalVars: 0,
    errors: 0,
    warnings: 0
  };
  
  // Parse files
  const envVars = parseEnvFile(envPath);
  const exampleVars = parseEnvFile(actualExamplePath);
  
  // Check if we have files to compare
  if (!envVars && !exampleVars) {
    return { ...result, noEnvFiles: true };
  }
  
  if (envVars) {
    result.totalVars = envVars.size;
  }
  
  // Compare example vs actual
  if (exampleVars && envVars) {
    // Missing: in example but not in actual
    for (const [key, value] of exampleVars) {
      if (!envVars.has(key)) {
        result.missing.push(key);
        result.errors++;
      } else if (envVars.get(key) === '' && value !== '') {
        // Empty: has example value but actual is empty
        result.empty.push(key);
        result.warnings++;
      }
    }
    
    // Extra: in actual but not in example
    for (const key of envVars.keys()) {
      if (!exampleVars.has(key)) {
        result.extra.push(key);
        result.warnings++;
      }
    }
  } else if (exampleVars && !envVars) {
    // No .env file but has example
    result.missing = Array.from(exampleVars.keys());
    result.errors = result.missing.length;
  }
  
  // Scan code for undefined vars
  if (scanCode) {
    const usages = scanForEnvVars(absDir);
    const definedVars = envVars || new Map();
    
    for (const [varName, locations] of usages) {
      if (!definedVars.has(varName)) {
        // Skip common Node.js env vars
        const commonVars = ['NODE_ENV', 'PATH', 'HOME', 'USER', 'SHELL', 'PWD', 'PORT'];
        if (!commonVars.includes(varName)) {
          result.undefined.push({ varName, locations });
          result.errors++;
        }
      }
    }
  }
  
  return result;
}

/**
 * Print results for a project
 */
function printResults(result) {
  console.log(`\n${BLUE}📁 Project: ${RESET}${result.dir}`);
  
  if (result.noEnvFiles) {
    console.log(`${DIM}   No .env or .env.example found${RESET}`);
    return;
  }
  
  // Summary line
  if (result.errors === 0 && result.warnings === 0) {
    if (!quiet) {
      console.log(`${GREEN}✅ All ${result.totalVars} env vars defined${RESET}`);
    }
  } else {
    if (result.missing.length > 0) {
      console.log(`${RED}❌ ${result.missing.length} missing from .env${RESET}`);
    }
    if (result.extra.length > 0) {
      console.log(`${YELLOW}⚠️  ${result.extra.length} extra vars (not in template)${RESET}`);
    }
    if (result.empty.length > 0) {
      console.log(`${YELLOW}⚠️  ${result.empty.length} empty (has example value)${RESET}`);
    }
    if (result.undefined.length > 0) {
      console.log(`${RED}❌ ${result.undefined.length} undefined in code${RESET}`);
    }
  }
  
  // Details
  if (result.missing.length > 0) {
    console.log(`\n${RED}Missing:${RESET}`);
    for (const v of result.missing) {
      console.log(`  ${DIM}-${RESET} ${v}`);
    }
  }
  
  if (result.extra.length > 0) {
    console.log(`\n${YELLOW}Extra (not in template):${RESET}`);
    for (const v of result.extra) {
      console.log(`  ${DIM}-${RESET} ${v}`);
    }
  }
  
  if (result.empty.length > 0) {
    console.log(`\n${YELLOW}Empty (has example value):${RESET}`);
    for (const v of result.empty) {
      console.log(`  ${DIM}-${RESET} ${v}`);
    }
  }
  
  if (result.undefined.length > 0) {
    console.log(`\n${RED}Undefined in code:${RESET}`);
    for (const { varName, locations } of result.undefined) {
      // Show first 3 locations
      const shown = locations.slice(0, 3);
      const more = locations.length - 3;
      for (const loc of shown) {
        console.log(`  ${DIM}-${RESET} process.env.${CYAN}${varName}${RESET} ${DIM}(${loc.file}:${loc.line})${RESET}`);
      }
      if (more > 0) {
        console.log(`    ${DIM}...and ${more} more${RESET}`);
      }
    }
  }
}

// Main
let hasErrors = false;
let hasWarnings = false;

console.log(`${BOLD}envcheck${RESET} — Environment validator`);
if (scanCode) {
  console.log(`${DIM}Code scanning enabled${RESET}`);
}

for (const dir of dirs) {
  if (!fs.existsSync(dir)) {
    console.log(`\n${RED}❌ Directory not found: ${dir}${RESET}`);
    hasErrors = true;
    continue;
  }
  
  const result = checkProject(dir);
  printResults(result);
  
  if (result.errors > 0) hasErrors = true;
  if (result.warnings > 0) hasWarnings = true;
}

// Summary
console.log('');
if (hasErrors || (strict && hasWarnings)) {
  console.log(`${RED}${BOLD}✗ Issues found${RESET}`);
  process.exit(1);
} else if (hasWarnings) {
  console.log(`${YELLOW}${BOLD}⚠ Warnings (use --strict to fail)${RESET}`);
  process.exit(0);
} else {
  console.log(`${GREEN}${BOLD}✓ All checks passed${RESET}`);
  process.exit(0);
}
