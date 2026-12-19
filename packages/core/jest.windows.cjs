// SPDX-License-Identifier: GPL-3.0-or-later
// Native Windows exercises different filesystem and process branches. Keep the
// global gate here. Linux and macOS enforce the individual source file floors.
const base = require('./jest.config.cjs');
module.exports = {
  ...base,
  coverageThreshold: { global: base.coverageThreshold.global },
};
