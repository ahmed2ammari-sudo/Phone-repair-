const fs = require('fs');
let content = fs.readFileSync('src/pages/Login.tsx', 'utf8');

content = content.replace(
  "import { auth } from '../lib/firebase';",
  "import { auth } from '../lib/firebase';\nimport { otpService } from '../services/otpService';"
);

content = content.replace(
  "await sendEmailVerification(userCredential.user);",
  "await otpService.requestOtp(userCredential.user);"
);

fs.writeFileSync('src/pages/Login.tsx', content);
