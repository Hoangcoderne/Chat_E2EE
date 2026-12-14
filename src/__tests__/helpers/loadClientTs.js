// src/__tests__/helpers/loadClientTs.js
// Helper compile và chạy trực tiếp các file TypeScript thuần logic trong client/src/
// bên trong một VM sandbox có window.crypto / btoa / atob riêng biệt,
// không làm bẩn global.window của môi trường Jest Node.js (tránh cảnh báo Mongoose).

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { webcrypto } = require('node:crypto');

const CLIENT_NODE_MODULES = path.resolve(__dirname, '../../../client/node_modules');
const tsPath = require.resolve('typescript', { paths: [__dirname, CLIENT_NODE_MODULES] });
const ts = require(tsPath);

/**
 * Load một module TypeScript từ client/src trong sandbox cô lập.
 * @param {string} absoluteTsPath - đường dẫn tuyệt đối tới file .ts
 * @param {Record<string, any>} [mocks] - map specifier (VD: '../auth') -> mock exports
 */
function loadClientTs(absoluteTsPath, mocks = {}) {
  const cache = new Map();

  function loadFile(filePath) {
    const resolved = fs.existsSync(filePath)
      ? filePath
      : fs.existsSync(`${filePath}.ts`)
        ? `${filePath}.ts`
        : `${filePath}.js`;

    if (cache.has(resolved)) {
      return cache.get(resolved).exports;
    }

    const source = fs.readFileSync(resolved, 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: resolved,
    });

    const moduleObj = { exports: {} };
    cache.set(resolved, moduleObj);

    const localRequire = (specifier) => {
      if (Object.prototype.hasOwnProperty.call(mocks, specifier)) {
        return mocks[specifier];
      }
      if (specifier.startsWith('.')) {
        return loadFile(path.resolve(path.dirname(resolved), specifier));
      }
      return require(specifier);
    };

    const sandbox = vm.createContext({
      module: moduleObj,
      exports: moduleObj.exports,
      require: localRequire,
      window: {
        crypto: webcrypto,
        btoa: globalThis.btoa,
        atob: globalThis.atob,
      },
      crypto: webcrypto,
      btoa: globalThis.btoa,
      atob: globalThis.atob,
      TextEncoder,
      TextDecoder,
      Uint8Array,
      ArrayBuffer,
      Map,
      Set,
      Promise,
      Error,
      console,
    });

    const script = new vm.Script(outputText, { filename: resolved });
    script.runInContext(sandbox);
    return moduleObj.exports;
  }

  return loadFile(absoluteTsPath);
}

module.exports = { loadClientTs };
