const fs = require('fs');

let content = fs.readFileSync('src/pages/Login.tsx', 'utf8');

// Add sendEmailVerification to imports
content = content.replace(
  "createUserWithEmailAndPassword,\n  sendPasswordResetEmail\n}",
  "createUserWithEmailAndPassword,\n  sendPasswordResetEmail,\n  sendEmailVerification\n}"
);

// Update handleRegister
content = content.replace(
  "await createUserWithEmailAndPassword(auth, email, password);\n      navigate('/');",
  "const userCredential = await createUserWithEmailAndPassword(auth, email, password);\n      await sendEmailVerification(userCredential.user);\n      navigate('/');"
);

fs.writeFileSync('src/pages/Login.tsx', content);
