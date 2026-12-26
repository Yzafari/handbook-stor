/**
 * Keeps the app-private offline cache out of Android auto backup and
 * device-to-device transfer, so a reinstall never restores old cached PDFs.
 * allowBackup is also false, but Android 12+ device transfer needs explicit rules.
 */
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const EXCLUDES = [
  '<exclude domain="file" path="pdf-cache/" />',
  '<exclude domain="file" path="handbook-documents/" />',
  '<exclude domain="file" path="handbook-standards/" />',
  '<exclude domain="database" path="handbook-distribution.db" />',
  '<exclude domain="database" path="handbook-distribution.db-wal" />',
  '<exclude domain="database" path="handbook-distribution.db-shm" />',
];

const BACKUP_RULES = `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
  ${EXCLUDES.join('\n  ')}
</full-backup-content>
`;

const DATA_EXTRACTION_RULES = `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
  <cloud-backup>
    ${EXCLUDES.join('\n    ')}
  </cloud-backup>
  <device-transfer>
    ${EXCLUDES.join('\n    ')}
  </device-transfer>
</data-extraction-rules>
`;

module.exports = function withPdfCacheBackupExclusion(config) {
  config = withAndroidManifest(config, (current) => {
    const application = current.modResults.manifest.application?.[0];
    if (application) {
      application.$['android:allowBackup'] = 'false';
      application.$['android:fullBackupContent'] = '@xml/backup_rules';
      application.$['android:dataExtractionRules'] = '@xml/data_extraction_rules';
    }
    return current;
  });
  config = withDangerousMod(config, ['android', async (current) => {
    const dir = path.join(current.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'backup_rules.xml'), BACKUP_RULES);
    fs.writeFileSync(path.join(dir, 'data_extraction_rules.xml'), DATA_EXTRACTION_RULES);
    return current;
  }]);
  return config;
};
