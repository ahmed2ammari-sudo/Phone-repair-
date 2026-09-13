import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  fr: {
    translation: {
      "app.title": "PHONE GMAO",
      "nav.dashboard": "Tableau de Bord",
      "nav.repairs": "Réparations",
      "nav.inventory": "Inventaire",
      "nav.products": "Produits",
      "nav.spareParts": "Pièces Détachées",
      "nav.accessories": "Accessoires",
      "nav.stockMovements": "Mouvements de Stock",
      "nav.sales": "Ventes",
      "nav.purchases": "Achats",
      "nav.reports": "Rapports",
      "nav.settings": "Paramètres",
      "auth.login": "Se connecter",
      "auth.email": "Email",
      "auth.password": "Mot de passe",
      "auth.googleSignIn": "Se connecter avec Google",
      "common.loading": "Chargement...",
      "common.error": "Erreur",
      "common.save": "Enregistrer",
      "common.cancel": "Annuler",
      "common.delete": "Supprimer",
      "common.edit": "Modifier",
      "common.add": "Ajouter",
      "common.search": "Rechercher...",
      "products.add": "Ajouter un produit",
      "products.sku": "SKU",
      "products.name": "Nom du produit",
      "products.category": "Catégorie",
      "products.brand": "Marque",
      "products.quality": "Qualité",
      "products.technology": "Technologie",
      "products.stock": "Stock",
      "products.price": "Prix",
      "products.cost": "Coût",
      "products.purchasePrice": "Prix d'achat",
      "products.sellingPrice": "Prix de vente",
    }
  },
  en: {
    translation: {
      "app.title": "PHONE CMMS",
      "nav.dashboard": "Dashboard",
      "nav.repairs": "Repairs",
      "nav.inventory": "Inventory",
      "nav.products": "Products",
      "nav.spareParts": "Spare Parts",
      "nav.accessories": "Accessories",
      "nav.stockMovements": "Stock Movements",
      "nav.sales": "Sales",
      "nav.purchases": "Purchases",
      "nav.reports": "Reports",
      "nav.settings": "Settings",
      "auth.login": "Log In",
      "auth.email": "Email",
      "auth.password": "Password",
      "auth.googleSignIn": "Sign In with Google",
      "common.loading": "Loading...",
      "common.error": "Error",
      "common.save": "Save",
      "common.cancel": "Cancel",
      "common.delete": "Delete",
      "common.edit": "Edit",
      "common.add": "Add",
      "common.search": "Search...",
      "products.add": "Add Product",
      "products.sku": "SKU",
      "products.name": "Product Name",
      "products.category": "Category",
      "products.brand": "Brand",
      "products.quality": "Quality",
      "products.technology": "Technology",
      "products.stock": "Stock",
      "products.price": "Price",
      "products.cost": "Cost",
      "products.purchasePrice": "Purchase Price",
      "products.sellingPrice": "Selling Price",
    }
  }
};

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: "fr",
    fallbackLng: "en",
    interpolation: {
      escapeValue: false
    }
  });

export default i18n;
