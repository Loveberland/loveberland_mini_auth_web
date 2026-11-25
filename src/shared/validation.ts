export type RegisterRequest = {
    username: string;
    password: string;
};

export const MIN_PASSWORD_LENGTH = 8;

export function checkPassword(password: string): string | null
{
    if (password.length < MIN_PASSWORD_LENGTH) {
        return `password must be at lease ${MIN_PASSWORD_LENGTH} characters`;
    }

    return null;
}