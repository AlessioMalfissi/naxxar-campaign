export interface IUser {
    id: string;
    email: string;
    displayName: string;
    emailVerified?: boolean;
    hasPassword?: boolean;
    pendingEmail?: string;
    isSuperAdmin?: boolean;
}
