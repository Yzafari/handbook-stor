const fs = require('fs');
const path = 'frontend/src/pages/Market.jsx';
let content = fs.readFileSync(path, 'utf8');

const importLine = "import { EmptyState, ErrorState, LoadingState } from '../components/common/PageState.jsx';";
const importReplacement = importLine + "\nimport AdminContactBar from '../components/common/AdminContactBar.jsx';";

content = content.replace(importLine, importReplacement);

const oldReturn = '  return (\n    <div className="space-y-6">\n      <div className="flex flex-wrap items-start justify-between gap-3">';
const newReturn = '  return (\n    <div className="space-y-6">\n      <AdminContactBar />\n      <div className="flex flex-wrap items-start justify-between gap-3">';

content = content.replace(oldReturn, newReturn);

fs.writeFileSync(path, content, 'utf8');
console.log('done');
"