cat << 'RULES' > firestore.rules
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Default deny
    match /{document=**} {
      allow read, write: if false;
    }

    // Helper functions
    function isSignedIn() {
      return request.auth != null;
    }
    function isOwner(rsc) {
      return rsc.data.userId == request.auth.uid;
    }
    function isCreatingOwner() {
      return request.resource.data.userId == request.auth.uid;
    }
    function isOwnerOrLegacy(rsc) {
      // Legacy data without userId is not accessible to anyone but admins.
      // Since there's no admin, the user will need to run a migration script.
      // But to be completely secure, we must enforce userId.
      return rsc.data.userId == request.auth.uid;
    }

    match /categories/{id} { 
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner();
    }
    match /brands/{id} { 
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner();
    }
    match /qualityGrades/{id} { 
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner();
    }
    match /technologies/{id} { 
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner();
    }
    match /deviceModels/{id} { 
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner();
    }
    match /deviceBrands/{id} { 
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner();
    }
    match /suppliers/{id} { 
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner();
    }
    match /products/{id} { 
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner();
    }

    // Core Inventory
    match /productVariants/{variantId} {
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() 
        && isCreatingOwner()
        && request.resource.data.currentStock >= 0
        && request.resource.data.averageCost >= 0;
        
      allow update: if isSignedIn() 
        && isOwner(resource) && isCreatingOwner()
        && request.resource.data.currentStock >= 0
        && request.resource.data.averageCost >= 0
        && (
           request.resource.data.currentStock == resource.data.currentStock 
           || 
           (
             request.resource.data.lastMovementId != null
             && existsAfter(/databases/$(database)/documents/stockMovements/$(request.resource.data.lastMovementId))
             && getAfter(/databases/$(database)/documents/stockMovements/$(request.resource.data.lastMovementId)).data.variantId == variantId
           )
        );
      allow delete: if false;
    }

    match /stockMovements/{movementId} {
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn()
        && isCreatingOwner()
        && request.resource.data.variantId != null
        && request.resource.data.quantity != 0;
      allow update: if false; // NEVER modify a movement
      allow delete: if false; // NEVER delete a movement
    }

    // Transactions
    match /purchases/{purchaseId} {
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner()
        && (resource.data.status == 'DRAFT' 
            || (resource.data.status == 'CONFIRMED' && request.resource.data.status == 'CANCELLED'));
      allow delete: if isSignedIn() && isOwner(resource) && resource.data.status == 'DRAFT';
      
      match /items/{itemId} {
        allow read: if isSignedIn() && get(/databases/$(database)/documents/purchases/$(purchaseId)).data.userId == request.auth.uid;
        allow create: if isSignedIn() 
           && getAfter(/databases/$(database)/documents/purchases/$(purchaseId)).data.status == 'CONFIRMED'
           && getAfter(/databases/$(database)/documents/purchases/$(purchaseId)).data.userId == request.auth.uid;
        allow update, delete: if false;
      }
    }

    match /sales/{saleId} {
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner()
        && (resource.data.status == 'DRAFT' 
            || (resource.data.status == 'CONFIRMED' && request.resource.data.status == 'CANCELLED'));
      allow delete: if isSignedIn() && isOwner(resource) && resource.data.status == 'DRAFT';
      
      match /items/{itemId} {
        allow read: if isSignedIn() && get(/databases/$(database)/documents/sales/$(saleId)).data.userId == request.auth.uid;
        allow create: if isSignedIn() 
           && getAfter(/databases/$(database)/documents/sales/$(saleId)).data.status == 'CONFIRMED'
           && getAfter(/databases/$(database)/documents/sales/$(saleId)).data.userId == request.auth.uid;
        allow update, delete: if false;
      }
    }

    match /repairs/{repairId} {
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if isSignedIn() && isOwner(resource) && isCreatingOwner();
      allow delete: if isSignedIn() && isOwner(resource) && resource.data.status == 'NEW';

      match /parts/{partId} {
        allow read: if isSignedIn() && get(/databases/$(database)/documents/repairs/$(repairId)).data.userId == request.auth.uid;
        allow create: if isSignedIn() 
           && getAfter(/databases/$(database)/documents/repairs/$(repairId)).data.status != 'DELIVERED'
           && getAfter(/databases/$(database)/documents/repairs/$(repairId)).data.userId == request.auth.uid;
        allow update, delete: if false;
      }
    }

    match /auditLogs/{logId} {
      allow read: if isSignedIn() && isOwner(resource);
      allow create: if isSignedIn() && isCreatingOwner();
      allow update: if false;
      allow delete: if false;
    }
  }
}
RULES
