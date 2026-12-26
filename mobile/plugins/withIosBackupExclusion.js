/**
 * Excludes the app-private offline cache (and the SQLite database that holds
 * its metadata) from iOS iCloud / iTunes / device-to-device backup, so a
 * reinstall never restores old cached PDFs.
 *
 * expo-file-system has no direct API for NSURLIsExcludedFromBackupKey, so this
 * plugin injects Swift into AppDelegate that runs at launch and again whenever
 * the app becomes active (covering folders/files created later in the session).
 */
const { withAppDelegate, CodeGenerator } = require('expo/config-plugins');

const IMPORT_TAG = 'ios-backup-exclusion-import';
const INIT_TAG = 'ios-backup-exclusion-init';

function addFoundationImport(src) {
  return CodeGenerator.mergeContents({
    src,
    newSrc: 'import Foundation',
    tag: IMPORT_TAG,
    anchor: /^import React$/,
    offset: 1,
    comment: '//',
  });
}

function addBackupExclusionInit(src) {
  const newSrc = [
    '// Exclude app-private cache + SQLite DB from iCloud/iTunes backup.',
    'let excludeIosBackupPaths: () -> Void = {',
    '  let fm = FileManager.default',
    '  guard let docs = fm.urls(for: .documentDirectory, in: .userDomainMask).first else { return }',
    '  let sqliteDir = docs.appendingPathComponent("SQLite")',
    '  let targets: [URL] = [',
    '    docs.appendingPathComponent("pdf-cache"),',
    '    docs.appendingPathComponent("handbook-documents"),',
    '    docs.appendingPathComponent("handbook-standards"),',
    '    sqliteDir,',
    '    sqliteDir.appendingPathComponent("handbook-distribution.db"),',
    '    sqliteDir.appendingPathComponent("handbook-distribution.db-wal"),',
    '    sqliteDir.appendingPathComponent("handbook-distribution.db-shm"),',
    '  ]',
    '  for base in targets {',
    '    var isDir: ObjCBool = false',
    '    guard fm.fileExists(atPath: base.path, isDirectory: &isDir) else { continue }',
    '    var values = URLResourceValues()',
    '    values.isExcludedFromBackup = true',
    '    var mutableBase = base',
    '    try? mutableBase.setResourceValues(values)',
    '    if isDir.boolValue, let enumerator = fm.enumerator(at: base, includingPropertiesForKeys: nil) {',
    '      for case let url as URL in enumerator {',
    '        var v = URLResourceValues()',
    '        v.isExcludedFromBackup = true',
    '        var mutableUrl = url',
    '        try? mutableUrl.setResourceValues(v)',
    '      }',
    '    }',
    '  }',
    '}',
    'excludeIosBackupPaths()',
    'NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { _ in excludeIosBackupPaths() }',
  ].join('\n');

  return CodeGenerator.mergeContents({
    src,
    newSrc,
    tag: INIT_TAG,
    anchor: /return super\.application\(application, didFinishLaunchingWithOptions: launchOptions\)/,
    offset: 0,
    comment: '//',
  });
}

module.exports = function withIosBackupExclusion(config) {
  return withAppDelegate(config, (current) => {
    if (current.modResults.language !== 'swift') {
      throw new Error('withIosBackupExclusion: AppDelegate is not Swift');
    }
    try {
      current.modResults.contents = addFoundationImport(current.modResults.contents).contents;
    } catch (error) {
      if (error.code !== 'ERR_NO_MATCH') throw error;
    }
    try {
      current.modResults.contents = addBackupExclusionInit(current.modResults.contents).contents;
    } catch (error) {
      if (error.code === 'ERR_NO_MATCH') {
        throw new Error('withIosBackupExclusion: could not find super.application call in AppDelegate');
      }
      throw error;
    }
    return current;
  });
};