export interface WorkDto {
  id: string;
  title: string;
  refAdlib: string;
  museum: string;
  absolutePath?: string;
}

export interface MuseumDto {
  entityUuid: string;
  entityLabel: string;
  entityType: string;
  code?: string;
  shortTitle?: string;
  logoUrl?: string;
  address?: {
    countryCode?: string;
    locality?: string;
    postalCode?: string;
    addressLine1?: string;
    addressLine2?: string;
  };
}
