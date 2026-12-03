'use strict';
/**
 * Minimal AMD loader for unit-testing dependency-free SuiteScript library modules in Node.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const LIB = path.join(__dirname, '..', 'src', 'FileCabinet', 'SuiteScripts', 'id_wht', 'lib');

function load(name) {
    const code = fs.readFileSync(path.join(LIB, `${name}.js`), 'utf8');
    let exported;
    const define = (deps, factory) => {
        if (deps.length) { throw new Error(`${name}: test loader only supports modules without dependencies`); }
        exported = factory();
    };
    vm.runInNewContext(code, { define, Math, JSON, Number, String, Object, Array, Error, parseFloat, parseInt });
    return exported;
}

module.exports = { load };
