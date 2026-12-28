import { writeFileSync } from 'node:fs';
import { buildPublicPreviewWorkspace } from '../server/src/db.ts';
const workspace = buildPublicPreviewWorkspace();
writeFileSync('src/data/previewWorkspace.ts',
  "import type { WorkspaceData } from '../types/uems.ts';\nexport const PREVIEW_WORKSPACE = " +
  JSON.stringify(workspace) + " as WorkspaceData;\n", 'utf8');
console.log('Generated schema-complete offline workspace.');
