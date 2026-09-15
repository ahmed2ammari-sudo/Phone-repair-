const fs = require('fs');
let code = fs.readFileSync('src/pages/Login.tsx', 'utf8');

code = code.replace(/await signInWithEmailAndPassword\(auth, email, password\);\s*navigate\('\/verify-email'\);/g, "await signInWithEmailAndPassword(auth, email, password);\n      navigate('/');");
code = code.replace(/await signInWithPopup\(auth, provider\);\s*navigate\('\/verify-email'\);/g, "await signInWithPopup(auth, provider);\n      navigate('/');");

fs.writeFileSync('src/pages/Login.tsx', code);
