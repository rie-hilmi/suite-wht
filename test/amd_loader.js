'use strict';
/**
 * Minimal AMD loader for unit-testing SuiteScript library modules in Node.
 * Module names are relative to SuiteScripts/id_wht/lib ('idwht_calc') or to SuiteScripts ('id_vat/lib/idl_vat_calc').
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', 'src', 'FileCabinet', 'SuiteScripts');
const LIB = path.join(ROOT, 'id_wht', 'lib');

const resolveName = (name) => (name.includes('/') ? path.join(ROOT, `${name}.js`) : path.join(LIB, `${name}.js`));
const SANDBOX = { Math, JSON, Number, String, Object, Array, Error, Date, Set, Map, RegExp, parseFloat, parseInt, isNaN, isFinite };

function load(name) {
    const code = fs.readFileSync(resolveName(name), 'utf8');
    let exported;
    const define = (deps, factory) => {
        if (deps.length) { throw new Error(`${name}: test loader only supports modules without dependencies`); }
        exported = factory();
    };
    vm.runInNewContext(code, Object.assign({ define }, SANDBOX));
    return exported;
}

/**
 * Loads a module whose dependencies are either entries of `mocks` (matched on the dependency string exactly,
 * e.g. { 'N/error': {...}, './idwht_config': {...} }) or other modules, loaded recursively with the same mocks.
 */
function loadFile(file, mocks) {
    const code = fs.readFileSync(file, 'utf8');
    let exported;
    const define = (deps, factory) => {
        const resolved = deps.map((d) => {
            if (Object.prototype.hasOwnProperty.call(mocks, d)) { return mocks[d]; }
            if (d.startsWith('./') || d.startsWith('../')) { return loadFile(path.join(path.dirname(file), `${d}.js`), mocks); }
            throw new Error(`${path.basename(file)}: no mock for ${d}`);
        });
        exported = factory(...resolved);
    };
    vm.runInNewContext(code, Object.assign({ define }, SANDBOX));
    return exported;
}

const loadWith = (name, mocks) => loadFile(resolveName(name), mocks);

module.exports = { load, loadWith };
