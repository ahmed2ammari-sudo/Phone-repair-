export interface Product {
  id: string;
  userId?: string;
  name: string;
  type: 'SPARE_PART' | 'ACCESSORY';
  categoryId?: string;
  brandId?: string;
  description?: string;
  imageUrl?: string;
  active: boolean;
  createdAt: any;
  updatedAt: any;
}

export interface ProductVariant {
  id: string;
  userId?: string;
  productId: string;
  sku: string;
  qualityId?: string;
  technologyId?: string;
  purchasePrice?: number;
  salePrice: number;
  sellingPrice?: number;
  averageCost: number;
  currentStock: number;
  minimumStock: number;
  active: boolean;
  createdAt: any;
  updatedAt: any;
  
  // Joined fields for UI convenience (populated on client side if needed)
  productName?: string;
  qualityName?: string;
  technologyName?: string;
}

export interface Category {
  id: string;
  userId?: string;
  name: string;
  active: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export interface Brand {
  id: string;
  userId?: string;
  name: string;
  active: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export interface QualityGrade {
  id: string;
  userId?: string;
  name: string;
  active: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export interface Technology {
  id: string;
  userId?: string;
  name: string;
  active: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export interface DeviceModel {
  id: string;
  deviceBrandId: string;
  name: string;
  modelCode: string;
  active: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
  active: boolean;
  createdAt: any;
}
