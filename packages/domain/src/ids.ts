declare const brand: unique symbol;

/** Nominal typing helper for domain identifiers. */
export type Brand<T, TBrand extends string> = T & { readonly [brand]: TBrand };

export type Uuid = Brand<string, 'Uuid'>;
export type TenantId = Brand<Uuid, 'TenantId'>;
export type UserId = Brand<Uuid, 'UserId'>;
export type GlobalPatientId = Brand<Uuid, 'GlobalPatientId'>;
export type TenantPatientId = Brand<Uuid, 'TenantPatientId'>;
export type CareEpisodeId = Brand<Uuid, 'CareEpisodeId'>;
export type TriageAssessmentId = Brand<Uuid, 'TriageAssessmentId'>;
export type QueueId = Brand<Uuid, 'QueueId'>;
export type QueueEntryId = Brand<Uuid, 'QueueEntryId'>;
export type ConsultationId = Brand<Uuid, 'ConsultationId'>;
export type RoomId = Brand<Uuid, 'RoomId'>;
export type SectorId = Brand<Uuid, 'SectorId'>;
export type DisplayDeviceId = Brand<Uuid, 'DisplayDeviceId'>;
export type ProfessionalId = Brand<Uuid, 'ProfessionalId'>;
export type AppointmentId = Brand<Uuid, 'AppointmentId'>;
