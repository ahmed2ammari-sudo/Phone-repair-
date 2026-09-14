const fs = require('fs');
let content = fs.readFileSync('src/pages/Onboarding.tsx', 'utf8');

content = content.replace(
  "import { useState } from 'react';",
  "import { useState, useEffect } from 'react';"
);

content = content.replace(
  "  // If they somehow get here after completing onboarding, send them home\n  if (profile?.onboardingCompleted) {\n    navigate('/');\n    return null;\n  }",
  "  // If they somehow get here after completing onboarding, send them home\n  useEffect(() => {\n    if (profile?.onboardingCompleted) {\n      navigate('/');\n    }\n  }, [profile, navigate]);\n\n  if (profile?.onboardingCompleted) return null;"
);

fs.writeFileSync('src/pages/Onboarding.tsx', content);
