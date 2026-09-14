const fs = require('fs');
let content = fs.readFileSync('src/pages/Onboarding.tsx', 'utf8');

// Replace the useState initializations with an effect that updates them when profile loads
const replacement = `
  // Form State
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  
  const [storeName, setStoreName] = useState(profile?.storeName || '');
  const [storeAddress, setStoreAddress] = useState(profile?.storeAddress || '');
  const [storeCity, setStoreCity] = useState(profile?.storeCity || '');
  const [storeCountry, setStoreCountry] = useState(profile?.storeCountry || '');
  
  const [currency, setCurrency] = useState(profile?.currency || 'EUR');
  const [timezone, setTimezone] = useState(profile?.timezone || 'Europe/Paris');

  useEffect(() => {
    if (profile) {
      if (profile.fullName) setFullName(profile.fullName);
      if (profile.phone) setPhone(profile.phone);
      if (profile.storeName) setStoreName(profile.storeName);
      if (profile.storeAddress) setStoreAddress(profile.storeAddress);
      if (profile.storeCity) setStoreCity(profile.storeCity);
      if (profile.storeCountry) setStoreCountry(profile.storeCountry);
      if (profile.currency) setCurrency(profile.currency);
      if (profile.timezone) setTimezone(profile.timezone);
    }
  }, [profile]);
`;

content = content.replace(
  /  \/\/ Form State[\s\S]*?(?=  \/\/ If they somehow get here)/,
  replacement
);

fs.writeFileSync('src/pages/Onboarding.tsx', content);
