import { useEffect, useState } from 'react';
import { FileText, ExternalLink, Download, Presentation, Loader2 } from 'lucide-react';
import Modal from './Modal';
import { convertPptUrlToPdf } from '../utils/pptToPdf';

export default function PptPreviewModal({ isOpen, onClose, resource, getSignedUrl }) {
  const [converting, setConverting] = useState(false);
  const [openingOffice, setOpeningOffice] = useState(false);
  const [error, setError] = useState('');
  const [pdfResult, setPdfResult] = useState(null);

  useEffect(() => {
    if (!isOpen) {
      if (pdfResult?.blobUrl) {
        URL.revokeObjectURL(pdfResult.blobUrl);
      }
      setPdfResult(null);
      setError('');
      setConverting(false);
      setOpeningOffice(false);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (pdfResult?.blobUrl) {
        URL.revokeObjectURL(pdfResult.blobUrl);
      }
    };
  }, [pdfResult]);

  if (!resource) return null;

  const handleViewAsPdf = async () => {
    setError('');
    setConverting(true);
    try {
      const signedUrl = await getSignedUrl(resource);
      const result = await convertPptUrlToPdf(signedUrl, resource.file_name);
      setPdfResult(result);
    } catch (err) {
      setError(err.message || 'Could not convert this PowerPoint to PDF.');
    } finally {
      setConverting(false);
    }
  };

  const handleOpenOffice = async () => {
    setError('');
    setOpeningOffice(true);
    try {
      const signedUrl = await getSignedUrl(resource);
      const officeUrl = `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(signedUrl)}`;
      window.open(officeUrl, '_blank', 'noopener,noreferrer');
      onClose();
    } catch (err) {
      setError(err.message || 'Unable to open Office preview.');
    } finally {
      setOpeningOffice(false);
    }
  };

  const handleDownloadPdf = () => {
    if (!pdfResult?.blobUrl) return;
    const a = document.createElement('a');
    a.href = pdfResult.blobUrl;
    a.download = pdfResult.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={pdfResult ? `PDF Preview — ${pdfResult.fileName}` : 'Choose Preview Format'}
      maxWidth={pdfResult ? 880 : 480}
    >
      {error && (
        <div className="alert alert-error" style={{ marginBottom: 14 }}>
          <span>{error}</span>
        </div>
      )}

      {!pdfResult ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            <strong>{resource.file_name}</strong> is a PowerPoint presentation. Choose how you want to view it:
          </p>

          <button
            type="button"
            className="btn btn-primary"
            style={{ justifyContent: 'flex-start', padding: '12px 16px' }}
            onClick={handleViewAsPdf}
            disabled={converting || openingOffice}
          >
            {converting ? <Loader2 size={18} className="spin" /> : <FileText size={18} />}
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontWeight: 600 }}>
                {converting ? 'Converting PPT to PDF...' : 'Convert & View as PDF'}
              </div>
              <div style={{ fontSize: 11.5, opacity: 0.88, fontWeight: 400 }}>
                Converts slides to a PDF and opens it right here (with Download PDF).
              </div>
            </div>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ justifyContent: 'flex-start', padding: '12px 16px' }}
            onClick={handleOpenOffice}
            disabled={converting || openingOffice}
          >
            <Presentation size={18} />
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontWeight: 600 }}>
                {openingOffice ? 'Opening Office Viewer...' : 'View Original PowerPoint'}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 400 }}>
                Opens the original PPT/PPTX in Microsoft Office Online Viewer.
              </div>
            </div>
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <span className="badge badge-accent">{pdfResult.slideCount} slides converted to PDF</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => window.open(pdfResult.blobUrl, '_blank', 'noopener,noreferrer')}
              >
                <ExternalLink size={14} /> Open PDF Tab
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleDownloadPdf}
              >
                <Download size={14} /> Download PDF
              </button>
            </div>
          </div>

          <iframe
            src={pdfResult.blobUrl}
            title={pdfResult.fileName}
            style={{
              width: '100%',
              height: '64vh',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              backgroundColor: '#ffffff',
            }}
          />
        </div>
      )}
    </Modal>
  );
}
