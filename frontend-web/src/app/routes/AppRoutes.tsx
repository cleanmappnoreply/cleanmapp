import { Routes, Route, Navigate } from 'react-router-dom';
import { Suspense } from 'react';

const Loader = () => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', color: '#005c2e' }}>
        Cargando…
    </div>
);

export default function AppRoutes() {
    return (
        <Suspense fallback={<Loader />}>
            <Routes>
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
        </Suspense>
    );
}
