// Read-only gate for the automation, including immediately before Gmail send.
// Exit 0 = eligible; 78 = skip. No fake-clock flag on this production command.
import { morningWindow } from './morning-window.js';
const result = morningWindow(process.argv[2]);
console.log(JSON.stringify(result));
process.exitCode = result.allowed ? 0 : 78;
