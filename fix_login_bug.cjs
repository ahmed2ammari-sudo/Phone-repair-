const fs = require('fs');
let content = fs.readFileSync('src/pages/Login.tsx', 'utf8');

content = content.replace(
  /await sendPasswordResetEmail,[\s\n]*sendEmailVerification\(auth, email\);/g,
  "await sendPasswordResetEmail(auth, email);"
);

fs.writeFileSync('src/pages/Login.tsx', content);
