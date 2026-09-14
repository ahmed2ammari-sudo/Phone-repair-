const fs = require('fs');
let content = fs.readFileSync('src/pages/VerifyEmail.tsx', 'utf8');

content = content.replace(
  "import { useState } from 'react';",
  "import { useState, useEffect } from 'react';"
);

content = content.replace(
  "  if (user?.emailVerified) {\n    navigate('/onboarding');\n    return null;\n  }",
  "  useEffect(() => {\n    if (user?.emailVerified) {\n      navigate('/onboarding');\n    }\n  }, [user, navigate]);\n\n  if (user?.emailVerified) return null;"
);

fs.writeFileSync('src/pages/VerifyEmail.tsx', content);
