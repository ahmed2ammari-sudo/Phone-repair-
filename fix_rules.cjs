const fs = require('fs');
let content = fs.readFileSync('firestore.rules', 'utf8');

const target = `    function isOwnerOrLegacy(rsc) {
      // Legacy data without userId is not accessible to anyone but admins.
      // Since there's no admin, the user will need to run a migration script.
      // But to be completely secure, we must enforce userId.
      return rsc.data.userId == request.auth.uid;
    }

    match /categories/{id} {`;

const replacement = `    function isOwnerOrLegacy(rsc) {
      // Legacy data without userId is not accessible to anyone but admins.
      // Since there's no admin, the user will need to run a migration script.
      // But to be completely secure, we must enforce userId.
      return rsc.data.userId == request.auth.uid;
    }

    match /users/{uid} {
      allow read, write: if isSignedIn() && request.auth.uid == uid;
    }

    match /categories/{id} {`;

content = content.replace(target, replacement);
fs.writeFileSync('firestore.rules', content);
