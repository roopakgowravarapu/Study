import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Download, Presentation, ExternalLink, RotateCcw } from 'lucide-react';
import Modal from './Modal';
import BookLoader from './BookLoader';
import { convertPptUrlToPdf } from '../utils/pptToPdf';

const PPT_ALWAYS_PDF_KEY = 'studyspace_ppt_always_pdf';

export default function PptPreviewModal({ isOpen, onClose, resource, getSignedUrl }) {
  const [converting, setConverting] = useState(false);
  const [openingOffice, setOpeningOffice] = useState(false);
  const [error, setError] = useState('');
  const [pdfResult, setPdfResult] = useState(null);
  const [alwaysPdf, setAlwaysPdf] = useState(
    () => localStorage.getItem(PPT_ALWAYS_PDF_KEY) === '1'
  );
  const autoRanRef = useRef(false);
  const convertingRef = useRef(false);

  const openPdfInNewTab = useCallback(async (savePreference = false) => {
    if (!resource || convertingRef.current) return;
    convertingRef.current = true;
    setError('');
    setConverting(true);
    if (savePreference) {
      localStorage.setItem(PPT_ALWAYS_PDF_KEY, '1');
    }

    // Pre-open tab synchronously so async conversion isn't blocked by popup blockers
    const tab = window.open('', '_blank');
    if (tab && !tab.closed) {
      tab.document.title = `Converting ${resource.file_name} to PDF...`;
      tab.document.body.innerHTML =
        '<div style="font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;color:#334155;">Converting PowerPoint to PDF...</div>';
    }

    try {
      const signedUrl = await getSignedUrl(resource);
      const cacheId = resource.id ? `${resource.id}:${resource.updated_at || resource.file_size || ''}` : '';
      const result = await convertPptUrlToPdf(signedUrl, resource.file_name, cacheId);

      if (tab && !tab.closed) {
        tab.location.href = result.blobUrl;
        onClose();
      } else {
        setPdfResult(result);
      }
    } catch (err) {
      if (tab && !tab.closed) tab.close();
      setError(err.message || 'Could not convert this PowerPoint to PDF.');
    } finally {
      convertingRef.current = false;
      setConverting(false);
    }
  }, [resource, getSignedUrl, onClose]);

  useEffect(() => {
    if (!isOpen) {
      autoRanRef.current = false;
      setPdfResult(null);
      setError('');
      setConverting(false);
      setOpeningOffice(false);
      return;
    }

    if (
      isOpen &&
      resource &&
      localStorage.getItem(PPT_ALWAYS_PDF_KEY) === '1' &&
      !autoRanRef.current
    ) {
      autoRanRef.current = true;
      openPdfInNewTab(false);
    }
  }, [isOpen, resource, openPdfInNewTab]);

  if (!resource) return null;

  const handleAlwaysPdfChange = (checked) => {
    setAlwaysPdf(checked);
    if (checked) {
      localStorage.setItem(PPT_ALWAYS_PDF_KEY, '1');
    } else {
      localStorage.removeItem(PPT_ALWAYS_PDF_KEY);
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

  const handleDownloadOriginal = async () => {
    try {
      const signedUrl = await getSignedUrl(resource);
      const a = document.createElement('a');
      a.href = signedUrl;
      a.download = resource.file_name;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setError(err.message || 'Unable to download original file.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={pdfResult ? `PDF Preview — ${pdfResult.fileName}` : 'Choose Preview Format'}
      maxWidth={pdfResult ? 880 : 480}
    >
      {error && (
        <div className="alert alert-error" style={{ marginBottom: 14, flexDirection: 'column', gap: 10 }}>
          <span>{error}</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => openPdfInNewTab(false)}
              disabled={converting}
            >
              <RotateCcw size={13} /> Retry Conversion
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleDownloadOriginal}
            >
              <Download size={13} /> Download Original
            </button>
          </div>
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
            onClick={() => openPdfInNewTab(alwaysPdf)}
            disabled={converting || openingOffice}
          >
            {converting ? <BookLoader size="inline" /> : <FileText size={18} />}
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontWeight: 600 }}>
                {converting ? 'Converting PPT to PDF...' : 'View as PDF in Separate Tab'}
              </div>
              <div style={{ fontSize: 11.5, opacity: 0.88, fontWeight: 400 }}>
                Converts slides to a PDF and opens it in a new browser tab.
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

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 13,
              color: 'var(--text-secondary)',
              cursor: 'pointer',
              paddingTop: 4,
            }}
          >
            <input
              type="checkbox"
              checked={alwaysPdf}
              onChange={(e) => handleAlwaysPdfChange(e.target.checked)}
            />
            <span>Always view PPT files as PDF in a separate tab (default)</span>
          </label>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {pdfResult.warnings?.length > 0 && (
            <div className="alert alert-info" style={{ marginBottom: 0 }}>
              <span>{pdfResult.warnings.join(' ')}</span>
            </div>
          )}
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
