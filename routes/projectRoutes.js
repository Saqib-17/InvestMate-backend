import express from 'express';
import { requireSignIn, isAdmin } from '../middleware/authMiddleware.js';
import uploadMiddleware from '../middleware/uploadMiddleware.js';
import {
    createProject,
    getAllProjects,
    getProjectById,
    updateProject,
    deleteProject,
    investInProject,
    projectRating,
    editComment,
    deleteComment
} from '../controllers/projectController.js';

const router = express.Router();

/**
 * Project Management (CRUD)
 */
// Create (Admin)
router.post(
    '/create',
    requireSignIn,
    uploadMiddleware.fields([
        { name: 'titleImage', maxCount: 1 },
        { name: 'helperImages', maxCount: 3 }
    ]),
    createProject
);

// Read (Public)
router.get('/get-all', getAllProjects);
router.get('/get/:id', getProjectById);

// Update/Delete (Admin)
router.put(
    '/update/:id',
    requireSignIn,
    isAdmin,
    uploadMiddleware.fields([
        { name: 'titleImage', maxCount: 1 },
        { name: 'helperImages', maxCount: 3 }
    ]),
    updateProject
);

router.delete('/delete/:id', requireSignIn, isAdmin, deleteProject);

/**
 * Investments (User)
 */
router.post('/invest/:id', requireSignIn, investInProject);

/**
 * Engagement (Ratings & Comments)
 */
router.post('/rate/:id', requireSignIn, projectRating);
router.put('/comment/edit/:id', requireSignIn, editComment);
router.delete('/comment/delete/:projectId/:commentId', requireSignIn, deleteComment);

export default router;
