import { Routes } from '@angular/router';

export const routes: Routes = [
    {
        path: '',
        redirectTo: 'dashboard',
        pathMatch: 'full'
    },
    {
        path: 'dashboard',
        loadComponent: () => import('./pages/dashboard/dashboard.component').then(m => m.DashboardComponent)
    },
    {
        path: 'new',
        loadComponent: () => import('./pages/project-new/project-new.component').then(m => m.ProjectNewComponent)
    },
    {
        path: 'project/:projectId',
        loadComponent: () => import('./main-window/main-window.component').then(m => m.MainWindowComponent),
        children: [
            {
                path: '',
                redirectTo: 'blockly',
                pathMatch: 'full'
            },
            {
                path: 'blockly',
                loadComponent: () => import('./editors/blockly-editor/blockly-editor.component').then(m => m.BlocklyEditorComponent)
            },
            {
                path: 'code',
                loadComponent: () => import('./editors/code-editor/code-editor.component').then(m => m.CodeEditorComponent)
            }
        ]
    },
    // Legacy routes: keep /main paths working during Electron-to-web transition
    {
        path: 'main',
        loadComponent: () => import('./main-window/main-window.component').then(m => m.MainWindowComponent),
        children: [
            {
                path: '',
                redirectTo: 'guide',
                pathMatch: 'full'
            },
            {
                path: 'guide',
                loadComponent: () => import('./pages/guide/guide.component').then(m => m.GuideComponent)
            },
            {
                path: 'project-new',
                loadComponent: () => import('./pages/project-new/project-new.component').then(m => m.ProjectNewComponent)
            },
            {
                path: 'playground',
                loadComponent: () => import('./pages/playground/playground.component').then(m => m.PlaygroundComponent),
                children: [
                    {
                        path: '',
                        redirectTo: 'list',
                        pathMatch: 'full'
                    },
                    {
                        path: 'list',
                        loadComponent: () => import('./pages/playground/example-list/example-list.component').then(m => m.ExampleListComponent)
                    },
                    {
                        path: 's/:name',
                        loadComponent: () => import('./pages/playground/subject-item/subject-item.component').then(m => m.SubjectItemComponent)
                    }
                ]
            },
            {
                path: 'blockly-editor',
                loadComponent: () => import('./editors/blockly-editor/blockly-editor.component').then(m => m.BlocklyEditorComponent)
            },
            {
                path: 'code-editor',
                loadComponent: () => import('./editors/code-editor/code-editor.component').then(m => m.CodeEditorComponent)
            }
        ]
    },
    {
        path: 'examples',
        loadComponent: () => import('./pages/example-gallery/example-gallery.component').then(m => m.ExampleGalleryComponent)
    },
    {
        path: 'p/:shareId',
        loadComponent: () => import('./pages/shared-project/shared-project.component').then(m => m.SharedProjectComponent)
    },
    {
        path: 'auth/callback',
        loadComponent: () => import('./pages/auth-callback/auth-callback.component').then(m => m.AuthCallbackComponent)
    },
    {
        path: "settings",
        loadComponent: () => import('./windows/settings/settings.component').then(m => m.SettingsComponent)
    },
    {
        path: "about",
        loadComponent: () => import('./windows/about/about.component').then(m => m.AboutComponent)
    },
    {
        path: "model-deploy",
        children: [
            {
                path: '',
                redirectTo: 'sscma',
                pathMatch: 'full'
            },
            {
                path: 'sscma/test',
                loadComponent: () => import('./windows/model-deploy/sscma-config/sscma-config.component').then(m => m.SscmaConfigComponent)
            },
            {
                path: 'sscma',
                loadComponent: () => import('./windows/model-deploy/sscma-deploy/sscma-deploy.component').then(m => m.SscmaDeployComponent)
            },
            {
                path: 'sscma/:step',
                loadComponent: () => import('./windows/model-deploy/sscma-deploy/sscma-deploy.component').then(m => m.SscmaDeployComponent)
            }
        ]
    },
    {
        path: "model-train",
        children: [
            {
                path: '',
                loadComponent: () => import('./windows/model-train/model-train.component').then(m => m.ModelTrainComponent)
            },
            {
                path: 'vision',
                loadComponent: () => import('./windows/model-train/vision-train/vision-train.component').then(m => m.VisionTrainComponent)
            },
            {
                path: 'vision/classification',
                loadComponent: () => import('./windows/model-train/vision-train/classification-train/classification-train.component').then(m => m.ClassificationTrainComponent)
            },
            {
                path: 'vision/detection',
                loadComponent: () => import('./windows/model-train/vision-train/detection-train/detection-train.component').then(m => m.DetectionTrainComponent)
            }
        ]
    },
    // Catch-all redirect to dashboard
    {
        path: '**',
        redirectTo: 'dashboard'
    }
];
