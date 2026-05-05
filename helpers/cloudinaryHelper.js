import cloudinary from '../config/cloudinary.js';

/**
 * Cloudinary Helper Utilities
 * 
 * Standardizes common Cloudinary operations.
 */

export const uploadImage = async (filePath, folder = 'investmate') => {
    try {
        const result = await cloudinary.uploader.upload(filePath, {
            folder: folder
        });
        return result;
    } catch (error) {
        throw new Error(`Cloudinary Upload Failed: ${error.message}`);
    }
};

export const deleteImage = async (publicId) => {
    try {
        if (!publicId) return;
        await cloudinary.uploader.destroy(publicId);
    } catch (error) {
        throw new Error(`Cloudinary Delete Failed: ${error.message}`);
    }
};

export default {
    uploadImage,
    deleteImage
};
