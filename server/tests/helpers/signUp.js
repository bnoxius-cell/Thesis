import userModel from '../../models/userModel.js';

// Signs a student up through the API on `agent` and marks the email verified, which is what most tests
// mean by "a student": until then the session only reaches the verify routes (middleware/userAuth.js).
export const registerVerified = async (agent, payload) => {
    const res = await agent.post('/api/auth/register').send(payload);
    await userModel.updateOne({ email: payload.email.trim().toLowerCase() }, { isAccountVerified: true });
    return res;
};
