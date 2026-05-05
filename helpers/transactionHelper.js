import mongoose from 'mongoose';

/**
 * Wraps a function in a Mongoose transaction.
 * @param {Function} work - An async function that takes a session as an argument.
 * @returns {Promise<any>} - The result of the work function.
 */
export const withTransaction = async (work) => {
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
        const result = await work(session);
        await session.commitTransaction();
        return result;
    } catch (error) {
        await session.abortTransaction();
        throw error;
    } finally {
        session.endSession();
    }
};

export default withTransaction;
